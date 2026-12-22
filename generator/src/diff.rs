//! Finding and applying differences between dumps.

use serde::{Deserialize, Serialize};

use crate::dump::{Class, Dump, Element, Enum, Field, Fields, Member};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(into = "i8", try_from = "i8")]
pub enum ActionType {
    Remove = -1,
    Change = 0,
    Add = 1,
}

impl From<ActionType> for i8 {
    fn from(t: ActionType) -> i8 {
        t as i8
    }
}

impl TryFrom<i8> for ActionType {
    type Error = String;
    fn try_from(v: i8) -> Result<Self, String> {
        match v {
            -1 => Ok(ActionType::Remove),
            0 => Ok(ActionType::Change),
            1 => Ok(ActionType::Add),
            _ => Err(format!("invalid action type {v}")),
        }
    }
}

fn is_empty(fields: &Fields) -> bool {
    fields.0.is_empty()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Action {
    #[serde(rename = "Type")]
    pub typ: ActionType,
    pub element: Element,
    pub primary: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub secondary: String,
    #[serde(default, skip_serializing_if = "is_empty")]
    pub fields: Fields,
}

/// An action, along with the values it replaced.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Change {
    pub action: Action,
    #[serde(default, skip_serializing_if = "is_empty")]
    pub prev: Fields,
}

// ─ Diff ──────────────────────────────────────────────────────────────────────

struct Differ(Vec<Change>);

impl Differ {
    fn push(&mut self, typ: ActionType, id: (Element, &str, &str), fields: Fields, prev: Fields) {
        let (element, primary, secondary) = id;
        self.0.push(Change {
            action: Action {
                typ,
                element,
                primary: primary.into(),
                secondary: secondary.into(),
                fields,
            },
            prev,
        });
    }

    fn add(&mut self, id: (Element, &str, &str), next: &Fields) {
        self.push(ActionType::Add, id, next.clone(), Fields::default());
    }

    fn remove(&mut self, id: (Element, &str, &str), prev: &Fields) {
        self.push(ActionType::Remove, id, Fields::default(), prev.clone());
    }

    /// One change per field that differs.
    fn change(&mut self, id: (Element, &str, &str), prev: &Fields, next: &Fields) {
        let one = |field: Field, v| Fields([(field, v)].into());
        for (field, n) in &next.0 {
            match prev.0.get(field) {
                Some(p) if p == n => {}
                p => {
                    let prev = p.map(|p| one(*field, p.clone())).unwrap_or_default();
                    self.push(ActionType::Change, id, one(*field, n.clone()), prev);
                }
            }
        }
    }

    fn class(&mut self, name: &str, prev: Option<&Class>, next: Option<&Class>) {
        let id = (Element::Class, name, "");
        match (prev, next) {
            (None, None) => {}
            // members of a removed class go with it, no need to list them
            (Some(p), None) => self.remove(id, &p.fields),
            (None, Some(n)) => {
                self.add(id, &n.fields);
                for (member, m) in &n.members {
                    self.add((m.kind, name, member), &m.fields);
                }
            }
            (Some(p), Some(n)) => {
                self.change(id, &p.fields, &n.fields);
                for (member, pm) in &p.members {
                    let id = (pm.kind, name, member.as_str());
                    match n.members.get(member) {
                        None => self.remove(id, &pm.fields),
                        Some(nm) if nm.kind == pm.kind => self.change(id, &pm.fields, &nm.fields),
                        // same name but it turned into something else
                        Some(nm) => {
                            self.remove(id, &pm.fields);
                            self.add((nm.kind, name, member), &nm.fields);
                        }
                    }
                }
                for (member, nm) in &n.members {
                    if !p.members.contains_key(member) {
                        self.add((nm.kind, name, member), &nm.fields);
                    }
                }
            }
        }
    }

    fn enm(&mut self, name: &str, prev: Option<&Enum>, next: Option<&Enum>) {
        let id = (Element::Enum, name, "");
        match (prev, next) {
            (None, None) => {}
            (Some(p), None) => self.remove(id, &p.fields),
            (None, Some(n)) => {
                self.add(id, &n.fields);
                for (item, i) in &n.items {
                    self.add((Element::EnumItem, name, item), i);
                }
            }
            (Some(p), Some(n)) => {
                self.change(id, &p.fields, &n.fields);
                for (item, pi) in &p.items {
                    let id = (Element::EnumItem, name, item.as_str());
                    match n.items.get(item) {
                        None => self.remove(id, pi),
                        Some(ni) => self.change(id, pi, ni),
                    }
                }
                for (item, ni) in &n.items {
                    if !p.items.contains_key(item) {
                        self.add((Element::EnumItem, name, item), ni);
                    }
                }
            }
        }
    }
}

/// Returns the sorted changes that turn prev into next.
pub fn diff(prev: &Dump, next: &Dump) -> Vec<Change> {
    let mut d = Differ(vec![]);
    for (name, p) in &prev.classes {
        d.class(name, Some(p), next.classes.get(name));
    }
    for (name, n) in &next.classes {
        if !prev.classes.contains_key(name) {
            d.class(name, None, Some(n));
        }
    }
    for (name, p) in &prev.enums {
        d.enm(name, Some(p), next.enums.get(name));
    }
    for (name, n) in &next.enums {
        if !prev.enums.contains_key(name) {
            d.enm(name, None, Some(n));
        }
    }
    let mut changes = d.0;
    changes.sort_by(|a, b| {
        let (a, b) = (&a.action, &b.action);
        a.element
            .primary()
            .cmp(&b.element.primary())
            .then_with(|| a.primary.cmp(&b.primary))
            .then_with(|| a.element.cmp(&b.element))
            .then_with(|| a.secondary.cmp(&b.secondary))
            .then_with(|| b.typ.cmp(&a.typ))
        // stable, so changed fields stay in name order
    });
    changes
}

// ─ Patch ─────────────────────────────────────────────────────────────────────

/// Applies one action to a dump.
pub fn patch(dump: &mut Dump, action: &Action) {
    let Action {
        typ,
        element,
        primary,
        secondary,
        fields,
    } = action;
    match element {
        Element::Class => match typ {
            ActionType::Add => dump
                .classes
                .entry(primary.clone())
                .or_default()
                .fields
                .set(fields),
            ActionType::Remove => {
                dump.classes.remove(primary);
            }
            ActionType::Change => {
                if let Some(class) = dump.classes.get_mut(primary) {
                    class.fields.set(fields);
                }
            }
        },
        Element::Enum => match typ {
            ActionType::Add => dump
                .enums
                .entry(primary.clone())
                .or_default()
                .fields
                .set(fields),
            ActionType::Remove => {
                dump.enums.remove(primary);
            }
            ActionType::Change => {
                if let Some(enm) = dump.enums.get_mut(primary) {
                    enm.fields.set(fields);
                }
            }
        },
        Element::EnumItem => {
            let Some(enm) = dump.enums.get_mut(primary) else {
                return;
            };
            match typ {
                ActionType::Add => enm.items.entry(secondary.clone()).or_default().set(fields),
                ActionType::Remove => {
                    enm.items.remove(secondary);
                }
                ActionType::Change => {
                    if let Some(item) = enm.items.get_mut(secondary) {
                        item.set(fields);
                    }
                }
            }
        }
        kind => {
            let Some(class) = dump.classes.get_mut(primary) else {
                return;
            };
            // only touch an existing member if it's the same type
            let existing = class.members.get_mut(secondary).filter(|m| m.kind == *kind);
            match (typ, existing) {
                (ActionType::Add | ActionType::Change, Some(m)) => m.fields.set(fields),
                (ActionType::Add, None) => {
                    let member = Member {
                        kind: *kind,
                        fields: fields.clone(),
                    };
                    class.members.insert(secondary.clone(), member);
                }
                (ActionType::Remove, Some(_)) => {
                    class.members.remove(secondary);
                }
                _ => {}
            }
        }
    }
}

// ─ Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn decode(classes: &str, enums: &str) -> Dump {
        Dump::decode(
            format!(r#"{{"Version":1,"Classes":[{classes}],"Enums":[{enums}]}}"#).as_bytes(),
        )
        .unwrap()
    }

    fn text(dump: &Dump) -> String {
        serde_json::to_string(dump).unwrap()
    }

    #[test]
    fn patching_a_diff_gives_next() {
        let a = decode(
            r#"{"Name":"A","Members":[{"MemberType":"Function","Name":"X"},{"MemberType":"Event","Name":"Y","Tags":["Hidden"]}]},{"Name":"Gone"}"#,
            r#"{"Name":"E","Items":[{"Name":"One","Value":1},{"Name":"Two","Value":2}]}"#,
        );
        // X swaps type, Y loses a tag, One is dropped which also shifts Two
        let b = decode(
            r#"{"Name":"A","Superclass":"New","Members":[{"MemberType":"Callback","Name":"X"},{"MemberType":"Event","Name":"Y"}]},{"Name":"New"}"#,
            r#"{"Name":"E","Items":[{"Name":"Two","Value":2}]}"#,
        );
        let mut dump = a.clone();
        let changes = diff(&a, &b);
        // the swap has to come out right no matter how it was sorted
        for change in &changes {
            patch(&mut dump, &change.action);
        }
        assert_eq!(text(&dump), text(&b));
        assert!(diff(&b, &b).is_empty());

        // prev holds enough to go back
        let tag = changes.iter().find(|c| c.action.secondary == "Y").unwrap();
        assert_eq!(tag.prev.strs(Field::Tags), ["Hidden"]);
    }
}
