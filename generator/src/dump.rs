//! API dump structures, and decoding from Roblox's JSON format.

use std::collections::BTreeMap;

use anyhow::{Result, bail};
use serde::{Deserialize, Deserializer, Serialize, Serializer};

// ─ Elements ──────────────────────────────────────────────────────────────────

/// Kind of API entity. Order matters, changes are sorted by it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Element {
    Class,
    Property,
    Function,
    Event,
    Callback,
    Enum,
    EnumItem,
}

impl Element {
    pub fn primary(self) -> Element {
        match self {
            Element::Enum | Element::EnumItem => Element::Enum,
            _ => Element::Class,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Element::Class => "Class",
            Element::Property => "Property",
            Element::Function => "Function",
            Element::Event => "Event",
            Element::Callback => "Callback",
            Element::Enum => "Enum",
            Element::EnumItem => "EnumItem",
        }
    }
}

// ─ Fields ────────────────────────────────────────────────────────────────────

/// Field of an entity. Kept in alphabetical order so maps iterate by name.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Field {
    CanLoad,
    CanSave,
    Category,
    Default,
    Index,
    LegacyNames,
    MemoryCategory,
    Parameters,
    PreferredDescriptor,
    ReadSecurity,
    ReturnType,
    Security,
    Superclass,
    Tags,
    ThreadSafety,
    Value,
    ValueType,
    WriteSecurity,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Type {
    pub category: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub optional: bool,
}

#[derive(Clone, Debug, Default, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Parameter {
    #[serde(rename = "Type")]
    pub typ: Type,
    pub name: String,
    pub optional: bool,
    pub default: String,
}

impl PartialEq for Parameter {
    fn eq(&self, o: &Self) -> bool {
        self.typ == o.typ
            && self.name == o.name
            && self.optional == o.optional
            // default means nothing unless it's optional
            && (!self.optional || self.default == o.default)
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct PreferredDescriptor {
    pub name: String,
    pub thread_safety: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Value {
    Bool(bool),
    Int(i64),
    Str(String),
    Strs(Vec<String>),
    Type(Type),
    Types(Vec<Type>),
    Params(Vec<Parameter>),
    Descriptor(PreferredDescriptor),
}

impl Value {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Fields(pub BTreeMap<Field, Value>);

impl Fields {
    pub fn str(&self, field: Field) -> &str {
        self.0.get(&field).and_then(Value::as_str).unwrap_or("")
    }

    pub fn bool(&self, field: Field) -> bool {
        matches!(self.0.get(&field), Some(Value::Bool(true)))
    }

    pub fn int(&self, field: Field) -> i64 {
        match self.0.get(&field) {
            Some(Value::Int(v)) => *v,
            _ => 0,
        }
    }

    pub fn strs(&self, field: Field) -> &[String] {
        match self.0.get(&field) {
            Some(Value::Strs(v)) => v,
            _ => &[],
        }
    }

    pub fn typ(&self, field: Field) -> Option<&Type> {
        match self.0.get(&field) {
            Some(Value::Type(v)) => Some(v),
            _ => None,
        }
    }

    pub fn types(&self, field: Field) -> &[Type] {
        match self.0.get(&field) {
            Some(Value::Types(v)) => v,
            _ => &[],
        }
    }

    pub fn params(&self, field: Field) -> &[Parameter] {
        match self.0.get(&field) {
            Some(Value::Params(v)) => v,
            _ => &[],
        }
    }

    /// Overwrites fields with those from another set.
    pub fn set(&mut self, from: &Fields) {
        self.0.extend(from.0.iter().map(|(k, v)| (*k, v.clone())));
    }

    /// Visits every type within the fields, as (field, is parameter, index, type).
    pub fn each_type(&self, mut visit: impl FnMut(Field, bool, i32, &Type)) {
        for (field, value) in &self.0 {
            match value {
                Value::Type(t) => visit(*field, false, -1, t),
                Value::Types(l) => {
                    for (i, t) in l.iter().enumerate() {
                        visit(*field, false, i as i32, t);
                    }
                }
                Value::Params(l) => {
                    for (i, p) in l.iter().enumerate() {
                        visit(*field, true, i as i32, &p.typ);
                    }
                }
                _ => {}
            }
        }
    }
}

impl Serialize for Fields {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        self.0.serialize(s)
    }
}

impl<'de> Deserialize<'de> for Fields {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        use serde::de::Error;
        // an empty list could be anything, so the field has to pick the type
        let raw = BTreeMap::<Field, serde_json::Value>::deserialize(d)?;
        let mut fields = BTreeMap::new();
        for (field, v) in raw {
            let value = match field {
                Field::CanLoad | Field::CanSave => serde_json::from_value(v).map(Value::Bool),
                Field::Index | Field::Value => serde_json::from_value(v).map(Value::Int),
                Field::LegacyNames | Field::Tags => serde_json::from_value(v).map(Value::Strs),
                Field::Parameters => serde_json::from_value(v).map(Value::Params),
                Field::ReturnType => serde_json::from_value(v).map(Value::Types),
                Field::ValueType => serde_json::from_value(v).map(Value::Type),
                Field::PreferredDescriptor => serde_json::from_value(v).map(Value::Descriptor),
                _ => serde_json::from_value(v).map(Value::Str),
            };
            fields.insert(field, value.map_err(D::Error::custom)?);
        }
        Ok(Fields(fields))
    }
}

// ─ Dump ──────────────────────────────────────────────────────────────────────

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Dump {
    pub classes: BTreeMap<String, Class>,
    pub enums: BTreeMap<String, Enum>,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Class {
    #[serde(flatten)]
    pub fields: Fields,
    #[serde(rename = "Members")]
    pub members: BTreeMap<String, Member>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Member {
    #[serde(rename = "MemberType")]
    pub kind: Element,
    #[serde(flatten)]
    pub fields: Fields,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Enum {
    #[serde(flatten)]
    pub fields: Fields,
    #[serde(rename = "Items")]
    pub items: BTreeMap<String, Fields>,
}

impl Dump {
    /// Visits the fields of every entity.
    pub fn each_entity(&self, mut visit: impl FnMut(Element, &Fields)) {
        for class in self.classes.values() {
            visit(Element::Class, &class.fields);
            for member in class.members.values() {
                visit(member.kind, &member.fields);
            }
        }
        for enm in self.enums.values() {
            visit(Element::Enum, &enm.fields);
            for item in enm.items.values() {
                visit(Element::EnumItem, item);
            }
        }
    }
}

// ─ Decoding ──────────────────────────────────────────────────────────────────

mod raw {
    use super::*;

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    pub struct Root {
        pub version: i64,
        #[serde(default)]
        pub classes: Vec<Class>,
        #[serde(default)]
        pub enums: Vec<Enum>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase", default)]
    #[derive(Default)]
    pub struct Class {
        pub name: String,
        pub superclass: String,
        pub memory_category: String,
        pub members: Vec<Member>,
        pub tags: Vec<Tag>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    pub struct Member {
        pub member_type: String,
        pub name: String,
        #[serde(default)]
        pub parameters: Vec<Parameter>,
        #[serde(default)]
        pub return_type: Option<OneOrMany>,
        #[serde(default)]
        pub security: Security,
        #[serde(default)]
        pub serialization: Serialization,
        #[serde(default)]
        pub thread_safety: String,
        #[serde(default)]
        pub category: String,
        #[serde(default)]
        pub default: String,
        #[serde(default)]
        pub value_type: Type,
        #[serde(default)]
        pub tags: Vec<Tag>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    pub struct Parameter {
        #[serde(rename = "Type")]
        pub typ: Type,
        pub name: String,
        pub default: Option<String>,
    }

    #[derive(Deserialize)]
    #[serde(untagged)]
    pub enum OneOrMany {
        One(Type),
        Many(Vec<Type>),
    }

    #[derive(Deserialize)]
    #[serde(untagged)]
    pub enum Security {
        One(String),
        Split {
            #[serde(rename = "Read", default)]
            read: String,
            #[serde(rename = "Write", default)]
            write: String,
        },
    }

    impl Default for Security {
        fn default() -> Self {
            Security::One(String::new())
        }
    }

    #[derive(Deserialize, Default)]
    #[serde(rename_all = "PascalCase", default)]
    pub struct Serialization {
        pub can_load: bool,
        pub can_save: bool,
    }

    #[derive(Deserialize)]
    #[serde(untagged)]
    pub enum Tag {
        Tag(String),
        Descriptor {
            #[serde(rename = "PreferredDescriptorName", default)]
            name: String,
            #[serde(rename = "ThreadSafety", default)]
            thread_safety: String,
        },
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    pub struct Enum {
        pub name: String,
        #[serde(default)]
        pub items: Vec<EnumItem>,
        #[serde(default)]
        pub tags: Vec<Tag>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    pub struct EnumItem {
        pub name: String,
        pub value: i64,
        #[serde(default)]
        pub legacy_names: Option<Vec<String>>,
        #[serde(default)]
        pub tags: Vec<Tag>,
    }
}

/// Dumps mark an optional type with a trailing question mark.
fn fix_type(mut t: Type) -> Type {
    if t.name.ends_with('?') {
        t.name.pop();
        t.optional = true;
    }
    t
}

fn tag_fields(fields: &mut BTreeMap<Field, Value>, raw: Vec<raw::Tag>) {
    let mut tags = vec![];
    let mut descriptor = PreferredDescriptor::default();
    for tag in raw {
        match tag {
            raw::Tag::Tag(t) => tags.push(t),
            raw::Tag::Descriptor {
                name,
                thread_safety,
            } => {
                descriptor = PreferredDescriptor {
                    name,
                    thread_safety,
                }
            }
        }
    }
    fields.insert(Field::Tags, Value::Strs(tags));
    fields.insert(Field::PreferredDescriptor, Value::Descriptor(descriptor));
}

fn member(m: raw::Member) -> Result<Member> {
    let kind = match m.member_type.as_str() {
        "Property" => Element::Property,
        "Function" => Element::Function,
        "Event" => Element::Event,
        "Callback" => Element::Callback,
        t => bail!("invalid member type {t:?}"),
    };
    let mut f = BTreeMap::new();
    f.insert(Field::ThreadSafety, Value::Str(m.thread_safety));

    if kind == Element::Property {
        let (read, write) = match m.security {
            raw::Security::Split { read, write } => (read, write),
            raw::Security::One(s) => (s.clone(), s),
        };
        f.insert(Field::ReadSecurity, Value::Str(read));
        f.insert(Field::WriteSecurity, Value::Str(write));
        f.insert(Field::CanLoad, Value::Bool(m.serialization.can_load));
        f.insert(Field::CanSave, Value::Bool(m.serialization.can_save));
        f.insert(Field::Category, Value::Str(m.category));
        f.insert(Field::Default, Value::Str(m.default));
        f.insert(Field::ValueType, Value::Type(fix_type(m.value_type)));
    } else {
        let security = match m.security {
            raw::Security::One(s) => s,
            raw::Security::Split { read, .. } => read,
        };
        f.insert(Field::Security, Value::Str(security));
        let params = m.parameters.into_iter().map(|p| Parameter {
            typ: fix_type(p.typ),
            name: p.name,
            // only functions have defaults
            optional: kind == Element::Function && p.default.is_some(),
            default: p
                .default
                .filter(|_| kind == Element::Function)
                .unwrap_or_default(),
        });
        f.insert(Field::Parameters, Value::Params(params.collect()));
        if kind != Element::Event {
            let types = match m.return_type {
                Some(raw::OneOrMany::One(t)) => vec![t],
                Some(raw::OneOrMany::Many(l)) => l,
                None => vec![],
            };
            f.insert(
                Field::ReturnType,
                Value::Types(types.into_iter().map(fix_type).collect()),
            );
        }
    }
    tag_fields(&mut f, m.tags);
    Ok(Member {
        kind,
        fields: Fields(f),
    })
}

impl Dump {
    /// Decodes an API dump in Roblox's JSON format.
    pub fn decode(data: &[u8]) -> Result<Dump> {
        // a few of the older files start with a BOM
        let data = data.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(data);
        let root: raw::Root = serde_json::from_slice(data)?;
        if root.version != 1 {
            bail!("version {} is unsupported", root.version);
        }

        let mut dump = Dump::default();
        for c in root.classes {
            let mut f = BTreeMap::new();
            f.insert(Field::Superclass, Value::Str(c.superclass));
            f.insert(Field::MemoryCategory, Value::Str(c.memory_category));
            tag_fields(&mut f, c.tags);
            let mut members = BTreeMap::new();
            for m in c.members {
                members.insert(m.name.clone(), member(m)?);
            }
            dump.classes.insert(
                c.name,
                Class {
                    fields: Fields(f),
                    members,
                },
            );
        }
        for e in root.enums {
            let mut f = BTreeMap::new();
            tag_fields(&mut f, e.tags);
            let mut items = BTreeMap::new();
            for (index, item) in e.items.into_iter().enumerate() {
                let mut f = BTreeMap::new();
                f.insert(Field::Value, Value::Int(item.value));
                f.insert(Field::Index, Value::Int(index as i64));
                f.insert(
                    Field::LegacyNames,
                    Value::Strs(item.legacy_names.unwrap_or_default()),
                );
                tag_fields(&mut f, item.tags);
                items.insert(item.name, Fields(f));
            }
            dump.enums.insert(
                e.name,
                Enum {
                    fields: Fields(f),
                    items,
                },
            );
        }
        Ok(dump)
    }
}

// ─ Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_members() {
        let dump = Dump::decode(
            br#"{"Version":1,"Classes":[{"Name":"A","Superclass":"B","MemoryCategory":"C","Members":[
                {"MemberType":"Function","Name":"F","Parameters":[{"Name":"p","Type":{"Category":"Primitive","Name":"int?"},"Default":"1"}],
                 "ReturnType":[{"Category":"Primitive","Name":"bool"},{"Category":"Class","Name":"A?"}],"Security":"None",
                 "Tags":["Yields",{"PreferredDescriptorName":"G","ThreadSafety":"Safe"}]}]}],"Enums":[]}"#,
        )
        .unwrap();
        let f = &dump.classes["A"].members["F"].fields;
        assert_eq!(f.strs(Field::Tags), ["Yields"]);
        assert!(f.params(Field::Parameters)[0].typ.optional);
        assert_eq!(f.params(Field::Parameters)[0].typ.name, "int");
        assert_eq!(
            f.types(Field::ReturnType)[1],
            Type {
                category: "Class".into(),
                name: "A".into(),
                optional: true
            }
        );
    }

    #[test]
    fn rejects_other_versions() {
        assert!(Dump::decode(br#"{"Version":2,"Classes":[],"Enums":[]}"#).is_err());
    }
}
