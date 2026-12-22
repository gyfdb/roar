//! Packs the API into a small binary database for the search page.
//!
//! Everything is little endian. The header has counts, followed by the strings,
//! then a table of fixed size rows for each entity type. The other half of this
//! is in `src/search/database.ts`, so keep them in sync.

use std::collections::{BTreeSet, HashMap};

use crate::dump::{Dump, Element, Field, Fields, Type};
use crate::index::Index;

const ROW_SIZE: usize = 23;

// ─ Cells ─────────────────────────────────────────────────────────────────────

#[derive(Clone, Copy)]
enum Method {
    Low,  // 4 bits, lower half
    High, // 4 bits, upper half
    U8,
    U16,
    U32,
}
use Method::*;

type Cell = (Method, usize, usize); // method, offset, value

macro_rules! cells {
    ($($name:ident = $method:ident $offset:literal;)*) => {
        $(#[allow(non_snake_case)]
        fn $name(v: usize) -> Cell { ($method, $offset, v) })*
    };
}

// rows are unions, so offsets overlap between entity types
cells! {
    PRIMARY = U16 0;
    SECONDARY = U16 2;
    FLAGS = U32 4;

    // Class
    SUPERCLASSES = U8 8;
    SUBCLASSES = U16 9;
    MEMBERS = U16 11;
    ANCESTOR = U8 13;
    SUPERCLASS = U16 15;
    SUBCLASS = U16 17;
    MEM_CAT = U16 19;

    // Member
    THREAD_SAFETY = Low 13;
    SECURITY = High 13;

    // Property
    CAN_SAVE = U8 11;
    CAN_LOAD = U8 12;
    READ_SECURITY = High 13;
    WRITE_SECURITY = Low 14;
    VALUE_TYPE_CAT = High 14;
    VALUE_TYPE_NAME = U16 15;
    CATEGORY = U16 19;
    DEFAULT = U16 21;

    // Function, Event, Callback
    RETURNS = U8 8;
    PARAMETERS = U16 9;
    PARAM_TYPE_OPT = U8 11;
    RETURN_TYPE_OPT = U8 12;
    PARAM_TYPE_CAT = Low 14;
    RETURN_TYPE_CAT = High 14;
    RETURN_TYPE_NAME = U16 15;
    PARAM_TYPE_NAME = U16 17;
    PARAM_NAME = U16 19;
    PARAM_DEFAULT = U16 21;

    // Enum, EnumItem
    ENUM_ITEMS = U16 9;
    LEGACY_NAMES = U8 8;
    ITEM_VALUE = U32 9;
    LEGACY_NAME = U16 15;

    // Type
    TYPE_CAT = Low 14;
}

#[derive(Default)]
struct Table {
    rows: usize,
    data: Vec<u8>,
}

impl Table {
    /// Unset cells are filled with ones.
    fn row(&mut self, cells: &[Cell]) {
        let mut row = [0xFF; ROW_SIZE];
        for &(method, i, v) in cells {
            match method {
                Low => row[i] = row[i] & 0xF0 | v as u8 & 0x0F,
                High => row[i] = row[i] & 0x0F | (v as u8 & 0x0F) << 4,
                U8 => row[i] = v as u8,
                U16 => row[i..i + 2].copy_from_slice(&(v as u16).to_le_bytes()),
                U32 => row[i..i + 4].copy_from_slice(&(v as u32).to_le_bytes()),
            }
        }
        self.rows += 1;
        self.data.extend(row);
    }
}

// ─ Strings ───────────────────────────────────────────────────────────────────

#[derive(Default)]
struct Strings {
    list: Vec<String>,
    ids: HashMap<String, usize>,
}

impl Strings {
    fn id(&mut self, s: &str) -> usize {
        // lengths are a single byte
        let s = &s[..s.floor_char_boundary(255)];
        if let Some(id) = self.ids.get(s) {
            return *id;
        }
        let id = self.list.len();
        self.list.push(s.into());
        self.ids.insert(s.into(), id);
        id
    }
}

/// A sorted set of strings, referred to by position.
struct Enumeration {
    items: Vec<String>,
}

impl Enumeration {
    fn id(&self, s: &str) -> usize {
        // the only thing that isn't in there is "None", which is the same as unset
        self.items.iter().position(|i| i == s).unwrap_or(0)
    }
}

// ─ Database ──────────────────────────────────────────────────────────────────

struct Builder {
    strings: Strings,
    tags: Enumeration,
    secs: Enumeration,
    safes: Enumeration,
    cats: Enumeration,
}

impl Builder {
    fn enumerate(&mut self, items: BTreeSet<String>) -> Enumeration {
        items.iter().for_each(|i| {
            self.strings.id(i);
        });
        Enumeration {
            items: items.into_iter().collect(),
        }
    }

    /// First bit is whether it's removed, the rest are tags.
    fn flags(&self, fields: Option<&Fields>, removed: bool) -> Cell {
        let tags = fields.map_or(&[][..], |f| f.strs(Field::Tags));
        FLAGS(
            tags.iter()
                .fold(removed as usize, |v, tag| v | 1 << (self.tags.id(tag) + 1)),
        )
    }

    fn sec(&self, fields: &Fields, field: Field) -> usize {
        self.secs.id(fields.str(field))
    }
}

/// Encodes the search database.
pub fn encode(index: &Index, dump: &Dump) -> anyhow::Result<Vec<u8>> {
    let none = || Enumeration { items: vec![] };
    let mut b = Builder {
        strings: Strings::default(),
        tags: none(),
        secs: none(),
        safes: none(),
        cats: none(),
    };
    b.strings.id("");

    let mut types = vec!["Class"];
    types.extend(&index.member_types);
    types.extend(["Enum", "EnumItem", "Type"]);
    types.iter().for_each(|t| {
        b.strings.id(t);
    });

    b.tags = b.enumerate(index.tag.clone());
    b.secs = b.enumerate(
        index
            .security
            .iter()
            .map(|s| if s == "None" { "" } else { s }.into())
            .collect(),
    );
    b.safes = b.enumerate(index.thread_safety.clone());
    let cats = ["Class", "Enum"].into_iter().map(String::from);
    b.cats = b.enumerate(
        cats.chain(index.typ.values().map(|t| t.category.clone()))
            .collect(),
    );

    let mut tables: HashMap<&str, Table> = types.iter().map(|t| (*t, Table::default())).collect();

    // Classes
    for (class, i) in &index.class {
        let d = &dump.classes[class];
        let members = index.member.get(class);
        let name = PRIMARY(b.strings.id(class));
        let table = tables.get_mut("Class").unwrap();
        table.row(&[
            name,
            b.flags(Some(&d.fields), i.removed),
            SUPERCLASSES(i.superclasses.len()),
            SUBCLASSES(i.subclasses.len()),
            MEMBERS(members.map_or(0, |m| m.len())),
            MEM_CAT(b.strings.id(d.fields.str(Field::MemoryCategory))),
        ]);
        for (n, sup) in i.superclasses.iter().enumerate() {
            table.row(&[name, ANCESTOR(n), SUPERCLASS(b.strings.id(sup))]);
        }
        for sub in &i.subclasses {
            table.row(&[name, SUBCLASS(b.strings.id(sub))]);
        }

        // Members
        for (member, i) in members.into_iter().flatten() {
            let f = &d.members[member].fields;
            let id = [name, SECONDARY(b.strings.id(member))];
            let table = tables.get_mut(i.member_type.name()).unwrap();
            let base = [
                id[0],
                id[1],
                b.flags(Some(f), i.removed),
                THREAD_SAFETY(b.safes.id(f.str(Field::ThreadSafety))),
            ];
            if i.member_type == Element::Property {
                let typ = f.typ(Field::ValueType).cloned().unwrap_or_default();
                let cells = [
                    CAN_SAVE(f.bool(Field::CanSave) as usize),
                    CAN_LOAD(f.bool(Field::CanLoad) as usize),
                    READ_SECURITY(b.sec(f, Field::ReadSecurity)),
                    WRITE_SECURITY(b.sec(f, Field::WriteSecurity)),
                    VALUE_TYPE_CAT(b.cats.id(&typ.category)),
                    VALUE_TYPE_NAME(b.strings.id(&typ.name)),
                    CATEGORY(b.strings.id(f.str(Field::Category))),
                    DEFAULT(b.strings.id(f.str(Field::Default))),
                ];
                table.row(&[&base[..], &cells].concat());
                continue;
            }

            let params = f.params(Field::Parameters);
            let returns: &[Type] = f.types(Field::ReturnType);
            let mut cells = base.to_vec();
            cells.push(PARAMETERS(params.len()));
            cells.push(SECURITY(b.sec(f, Field::Security)));
            if i.member_type != Element::Event {
                cells.push(RETURNS(returns.len()));
            }
            table.row(&cells);
            for ret in returns {
                table.row(&[
                    id[0],
                    id[1],
                    RETURN_TYPE_OPT(ret.optional as usize),
                    RETURN_TYPE_CAT(b.cats.id(&ret.category)),
                    RETURN_TYPE_NAME(b.strings.id(&ret.name)),
                ]);
            }
            for param in params {
                let mut cells = vec![
                    id[0],
                    id[1],
                    PARAM_TYPE_OPT(param.typ.optional as usize),
                    PARAM_TYPE_CAT(b.cats.id(&param.typ.category)),
                    PARAM_TYPE_NAME(b.strings.id(&param.typ.name)),
                    PARAM_NAME(b.strings.id(&param.name)),
                ];
                if param.optional {
                    cells.push(PARAM_DEFAULT(b.strings.id(&param.default)));
                }
                table.row(&cells);
            }
        }
    }

    // Enums
    for (enm, i) in &index.enm {
        let d = &dump.enums[enm];
        let items = index.enum_item.get(enm);
        let name = PRIMARY(b.strings.id(enm));
        tables.get_mut("Enum").unwrap().row(&[
            name,
            b.flags(Some(&d.fields), i.removed),
            ENUM_ITEMS(items.map_or(0, |i| i.len())),
        ]);
        let table = tables.get_mut("EnumItem").unwrap();
        for (item, i) in items.into_iter().flatten() {
            let f = &d.items[item];
            let id = SECONDARY(b.strings.id(item));
            let legacy = f.strs(Field::LegacyNames);
            table.row(&[
                name,
                id,
                b.flags(Some(f), i.removed),
                LEGACY_NAMES(legacy.len()),
                ITEM_VALUE(f.int(Field::Value) as usize),
            ]);
            for legacy in legacy {
                table.row(&[name, id, LEGACY_NAME(b.strings.id(legacy))]);
            }
        }
    }

    // Types
    for (typ, i) in &index.typ {
        tables.get_mut("Type").unwrap().row(&[
            PRIMARY(b.strings.id(typ)),
            b.flags(None, i.removed),
            TYPE_CAT(b.cats.id(&i.category)),
        ]);
    }

    // it has room to grow, but better to hear about it than ship garbage
    let blob: String = b.strings.list.concat();
    let fits = b.strings.list.len() < 0xFFFF
        && blob.len() < 1 << 24
        && b.tags.items.len() < 32
        && [&b.secs, &b.safes, &b.cats]
            .iter()
            .all(|e| e.items.len() < 0xF)
        && tables.values().all(|t| t.rows <= 0xFFFF);
    anyhow::ensure!(fits, "the API outgrew the search database format");

    // Write it all out
    let enums = [&b.tags, &b.secs, &b.safes, &b.cats];
    let mut out = vec![];
    out.extend((b.strings.list.len() as u16).to_le_bytes());
    out.extend(&(blob.len() as u32).to_le_bytes()[..3]);
    out.push(types.len() as u8);
    out.extend(enums.iter().map(|e| e.items.len() as u8));
    for typ in &types {
        out.extend((tables[typ].rows as u16).to_le_bytes());
    }
    out.extend(b.strings.list.iter().map(|s| s.len() as u8));
    out.extend(blob.as_bytes());
    out.extend(types.iter().map(|t| b.strings.ids[*t] as u8));
    for e in enums {
        out.extend(e.items.iter().map(|i| b.strings.ids[i] as u8));
    }
    for typ in &types {
        out.extend(&tables[typ].data);
    }
    Ok(out)
}
