//! Lookups that would be annoying to work out while rendering.

use std::collections::{BTreeMap, BTreeSet};

use chrono::Datelike;
use serde::Serialize;

use crate::diff::ActionType;
use crate::dump::{Dump, Element, Field, Type};
use crate::history::{History, Objects};

const MEMBER_TYPES: [Element; 4] = [
    Element::Property,
    Element::Function,
    Element::Event,
    Element::Callback,
];

#[derive(Default, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Index {
    pub root_classes: Vec<String>,
    pub member_types: Vec<&'static str>,
    pub type_categories: BTreeSet<String>,
    pub tag: BTreeSet<String>,
    pub security: BTreeSet<String>,
    pub thread_safety: BTreeSet<String>,

    pub class: BTreeMap<String, Class>,
    pub member: BTreeMap<String, BTreeMap<String, Member>>,
    #[serde(rename = "Enum")]
    pub enm: BTreeMap<String, Enum>,
    pub enum_item: BTreeMap<String, BTreeMap<String, EnumItem>>,
    #[serde(rename = "Type")]
    pub typ: BTreeMap<String, TypeEntry>,

    pub min_year: i32,
    pub max_year: i32,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Class {
    pub name: String,
    pub removed: bool,
    pub has_removed: bool, // has a removed descendant
    pub subclasses: Vec<String>,
    pub superclasses: Vec<String>, // closest first
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub related: Vec<TypeRef>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Member {
    pub class: String,
    pub name: String,
    pub member_type: Element,
    pub removed: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub related: Vec<TypeRef>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Enum {
    pub name: String,
    pub removed: bool,
    pub items_by_value: Vec<String>,
    pub items_by_index: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub related: Vec<TypeRef>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct EnumItem {
    #[serde(rename = "Enum")]
    pub enm: String,
    pub name: String,
    pub removed: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct TypeEntry {
    pub category: String,
    pub name: String,
    pub removed: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub related: Vec<TypeRef>,
}

/// A type being used by a member. Sorts by field order.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct TypeRef {
    pub removed: bool,
    pub class: String,
    pub member_type: Element,
    pub member: String,
    pub field: Field,
    #[serde(serialize_with = "kind")]
    pub kind: bool, // true when it's a parameter
    pub index: i32,
    #[serde(rename = "Type")]
    pub typ: Type,
}

fn kind<S: serde::Serializer>(param: &bool, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(if *param { "Parameter" } else { "Type" })
}

impl Index {
    pub fn build(history: &History, objects: &Objects, dump: &Dump) -> Index {
        let changes: Vec<_> = history.updates.iter().flat_map(|u| &u.changes).collect();
        // whichever of add or remove came last
        let removed = |ids: &[usize]| {
            let last = ids
                .iter()
                .rev()
                .map(|id| changes[*id].action.typ)
                .find(|t| *t != ActionType::Change);
            last != Some(ActionType::Add)
        };
        let mut index = Index {
            min_year: history.updates.first().map_or(0, |u| u.date.year()),
            max_year: history.updates.last().map_or(0, |u| u.date.year()),
            ..Default::default()
        };

        // Classes
        for (name, ids) in &objects.class {
            let mut superclasses = vec![];
            let mut sup = dump.classes[name].fields.str(Field::Superclass);
            while let Some(class) = dump.classes.get(sup) {
                // guards against a loop, which would take a class being renamed in
                // a really unlucky way
                if superclasses.iter().any(|s| s == sup) {
                    break;
                }
                superclasses.push(sup.to_string());
                sup = class.fields.str(Field::Superclass);
            }
            let class = Class {
                name: name.clone(),
                removed: removed(ids),
                superclasses,
                ..Default::default()
            };
            index.class.insert(name.clone(), class);
        }
        for name in objects.class.keys() {
            let sup = dump.classes[name].fields.str(Field::Superclass);
            let gone = index.class[name].removed;
            // a class with a removed superclass still looks like a root
            if index.class.get(sup).is_none_or(|s| s.removed && !gone) {
                index.root_classes.push(name.clone());
            }
            if let Some(sup) = index.class.get_mut(sup) {
                sup.subclasses.push(name.clone());
            }
            if gone {
                for sup in index.class[name].superclasses.clone() {
                    if let Some(sup) = index.class.get_mut(&sup) {
                        sup.has_removed = true;
                    }
                }
            }
        }

        // Enums
        for (name, ids) in &objects.enm {
            let items = &dump.enums[name].items;
            let sorted = |field| {
                let mut names: Vec<_> = items.keys().cloned().collect();
                names.sort_by_key(|n| items[n].int(field));
                names
            };
            let enm = Enum {
                name: name.clone(),
                removed: removed(ids),
                items_by_value: sorted(Field::Value),
                items_by_index: sorted(Field::Index),
                related: vec![],
            };
            index.enm.insert(name.clone(), enm);
        }
        for (enm, items) in &objects.enum_item {
            let entries = items.iter().map(|(name, ids)| {
                let item = EnumItem {
                    enm: enm.clone(),
                    name: name.clone(),
                    removed: removed(ids),
                };
                (name.clone(), item)
            });
            index.enum_item.insert(enm.clone(), entries.collect());
        }

        // Types
        for (name, refs) in &objects.typ {
            let category = refs[0].value.category.clone();
            index.type_categories.insert(category.clone());
            let typ = TypeEntry {
                category,
                name: name.clone(),
                removed: true,
                related: vec![],
            };
            index.typ.insert(name.clone(), typ);
        }

        // Members
        for (class_name, members) in &objects.member {
            let class_removed = index.class[class_name].removed;
            for (name, ids) in members {
                let member = &dump.classes[class_name].members[name];
                let gone = removed(ids);
                for field in [Field::Security, Field::ReadSecurity, Field::WriteSecurity] {
                    if member.fields.0.contains_key(&field) {
                        index.security.insert(member.fields.str(field).into());
                    }
                }
                index
                    .thread_safety
                    .insert(member.fields.str(Field::ThreadSafety).into());

                let mut related = vec![];
                member.fields.each_type(|field, param, i, typ| {
                    let r = TypeRef {
                        removed: gone || class_removed,
                        class: class_name.clone(),
                        member_type: member.kind,
                        member: name.clone(),
                        field,
                        kind: param,
                        index: i,
                        typ: typ.clone(),
                    };
                    index
                        .class
                        .get_mut(class_name)
                        .unwrap()
                        .related
                        .push(r.clone());
                    let target = match typ.category.as_str() {
                        "Class" => index.class.get_mut(&typ.name).map(|c| &mut c.related),
                        "Enum" => index.enm.get_mut(&typ.name).map(|e| &mut e.related),
                        _ => index.typ.get_mut(&typ.name).map(|t| &mut t.related),
                    };
                    match target {
                        Some(target) => target.push(r.clone()),
                        None => println!(
                            "{class_name}.{name} refers to missing {} {}",
                            typ.category, typ.name
                        ),
                    }
                    if matches!(typ.category.as_str(), "Class" | "Enum") {
                        related.push(r);
                    }
                });
                related.sort();
                let entry = Member {
                    class: class_name.clone(),
                    name: name.clone(),
                    member_type: member.kind,
                    removed: gone,
                    related,
                };
                index
                    .member
                    .entry(class_name.clone())
                    .or_default()
                    .insert(name.clone(), entry);
            }
        }
        index.class.values_mut().for_each(|c| c.related.sort());
        index.enm.values_mut().for_each(|e| e.related.sort());
        for typ in index.typ.values_mut() {
            typ.related.sort();
            typ.removed = typ.related.iter().all(|r| r.removed);
        }

        dump.each_entity(|_, fields| index.tag.extend(fields.strs(Field::Tags).iter().cloned()));
        index.member_types = MEMBER_TYPES
            .into_iter()
            .filter(|t| {
                index
                    .member
                    .values()
                    .flat_map(|m| m.values())
                    .any(|m| m.member_type == *t)
            })
            .map(Element::name)
            .collect();
        index
    }
}
