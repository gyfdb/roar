//! History of every change to the API.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{BufReader, BufWriter, ErrorKind};
use std::path::Path;

use anyhow::{Context, Result, ensure};
use chrono::{DateTime, FixedOffset};
use flate2::{Compression, read::GzDecoder, write::GzEncoder};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::archive::{Archive, Build, Version};
use crate::diff::{Action, ActionType, Change, diff, patch};
use crate::dump::{Dump, Element, Field, Fields, Type, Value};

/// How many dumps to have in memory at once.
const BATCH: usize = 32;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Update {
    #[serde(rename = "GUID")]
    pub guid: String,
    pub date: DateTime<FixedOffset>,
    pub version: Version,
    pub changes: Vec<Change>,
}

#[derive(Default, Serialize, Deserialize)]
pub struct History {
    pub updates: Vec<Update>,
}

// ─ Storage ───────────────────────────────────────────────────────────────────

impl History {
    /// Reads stored history. Nothing stored just means an empty history.
    pub fn read(path: &Path) -> Result<History> {
        let file = match File::open(path) {
            Err(err) if err.kind() == ErrorKind::NotFound => return Ok(History::default()),
            file => file.with_context(|| format!("open {}", path.display()))?,
        };
        serde_json::from_reader(BufReader::new(GzDecoder::new(BufReader::new(file))))
            .with_context(|| format!("decode {}", path.display()))
    }

    pub fn write(&self, path: &Path) -> Result<()> {
        // write next to it first, so a crash can't eat the history
        let tmp = path.with_extension("tmp");
        let mut gz = GzEncoder::new(BufWriter::new(File::create(&tmp)?), Compression::best());
        serde_json::to_writer(&mut gz, self)?;
        gz.finish()?
            .into_inner()
            .map_err(|e| e.into_error())?
            .sync_all()?;
        std::fs::rename(&tmp, path)?;
        Ok(())
    }
}

// ─ Merging ───────────────────────────────────────────────────────────────────

/// Replays an update onto a dump.
fn replay(dump: &mut Dump, update: &Update) {
    for change in &update.changes {
        patch(dump, &change.action);
    }
}

impl History {
    /// Brings history up to date with the archive. Builds that are already in
    /// the history aren't fetched again, other than the last few. Those can
    /// still get fixed in the archive.
    pub fn merge(mut self, archive: &Archive, recheck: usize) -> Result<History> {
        let builds = archive.builds()?;
        println!(
            "{} builds in archive, {} in history",
            builds.len(),
            self.updates.len()
        );

        // builds don't disappear, so the archive has to be broken or the wrong one
        let archived: HashSet<&str> = builds.iter().map(|b| b.guid.as_str()).collect();
        let gone = self
            .updates
            .iter()
            .filter(|u| !archived.contains(u.guid.as_str()))
            .count();
        ensure!(
            gone == 0,
            "{gone} builds in the history aren't in the archive, use --fresh if that's right"
        );
        self.updates
            .truncate(self.updates.len().saturating_sub(recheck));

        // usually new builds only show up at the end, so everything up to there
        // can be kept as is
        let same = self
            .updates
            .iter()
            .zip(&builds)
            .take_while(|(u, b)| u.guid == b.guid)
            .count();
        let rest = self.updates.split_off(same);
        let mut prev = Dump::default();
        for update in &self.updates {
            replay(&mut prev, update);
        }

        // anything past that has to be diffed again, but not fetched
        let mut stored: HashMap<&str, usize> = HashMap::new();
        for (i, update) in rest.iter().enumerate() {
            stored.insert(&update.guid, i);
        }
        let mut cursor = (prev.clone(), 0);

        for batch in builds[same..].chunks(BATCH) {
            let mut known: HashMap<&str, Dump> = HashMap::new();
            for build in batch {
                let Some(&i) = stored.get(build.guid.as_str()) else {
                    continue;
                };
                // both lists are in date order, unless a date got edited
                if i < cursor.1 {
                    continue;
                }
                while cursor.1 <= i {
                    replay(&mut cursor.0, &rest[cursor.1]);
                    cursor.1 += 1;
                }
                known.insert(&build.guid, cursor.0.clone());
            }

            let dumps = batch
                .par_iter()
                .map(|build| {
                    if let Some(dump) = known.get(build.guid.as_str()) {
                        return Ok(Some((build, dump.clone())));
                    }
                    // a failed fetch stops everything, or there'd be a hole in
                    // the history from then on
                    let data = archive.dump(build)?;
                    match Dump::decode(&data) {
                        Ok(dump) => Ok(Some((build, dump))),
                        Err(err) => {
                            println!("bad api {}: {err}", build.guid);
                            Ok(None)
                        }
                    }
                })
                .collect::<Result<Vec<Option<(&Build, Dump)>>>>()?;
            let dumps: Vec<_> = dumps.into_iter().flatten().collect();

            let updates: Vec<Update> = dumps
                .par_iter()
                .enumerate()
                .map(|(i, (build, next))| Update {
                    guid: build.guid.clone(),
                    date: build.date,
                    version: build.version,
                    changes: diff(if i == 0 { &prev } else { &dumps[i - 1].1 }, next),
                })
                .collect();
            for update in &updates {
                println!(
                    "{} {} {:5} changes",
                    update.guid,
                    update.version,
                    update.changes.len()
                );
            }
            self.updates.extend(updates);
            if let Some((_, last)) = dumps.into_iter().next_back() {
                prev = last;
            }
        }
        Ok(self)
    }

    /// Returns a dump of everything that ever existed. Removed entities stay
    /// as they last were.
    pub fn retained(&self) -> Dump {
        let mut dump = Dump::default();
        for change in self.updates.iter().flat_map(|u| &u.changes) {
            if change.action.typ != ActionType::Remove {
                patch(&mut dump, &change.action);
            }
        }
        dump
    }
}

// ─ Tags ──────────────────────────────────────────────────────────────────────

/// Visits tags and security contexts.
fn each_tag(fields: &mut Fields, visit: &mut impl FnMut(&mut String)) {
    for field in [Field::Security, Field::ReadSecurity, Field::WriteSecurity] {
        if let Some(Value::Str(tag)) = fields.0.get_mut(&field) {
            visit(tag);
        }
    }
    if let Some(Value::Strs(tags)) = fields.0.get_mut(&Field::Tags) {
        tags.iter_mut().for_each(visit);
    }
}

/// Picks whichever has the most uppercase letters. WriteOnly over writeonly.
fn is_better(cur: &str, next: &str) -> bool {
    let uppers = |s: &str| s.chars().filter(|c| c.is_uppercase()).count();
    let (cu, nu) = (uppers(cur), uppers(next));
    nu > cu || (nu == cu && !cur.starts_with(char::is_uppercase))
}

impl History {
    fn each_tag(&mut self, mut visit: impl FnMut(&mut String)) {
        for change in self.updates.iter_mut().flat_map(|u| &mut u.changes) {
            each_tag(&mut change.action.fields, &mut visit);
            each_tag(&mut change.prev, &mut visit);
        }
    }

    /// Makes tags that only differ by case the same.
    pub fn normalize_tags(&mut self) {
        let mut canon: HashMap<String, String> = HashMap::new();
        self.each_tag(|tag| {
            let cur = canon
                .entry(tag.to_lowercase())
                .or_insert_with(|| tag.clone());
            if is_better(cur, tag) {
                *cur = tag.clone();
            }
        });
        self.each_tag(|tag| {
            let c = &canon[&tag.to_lowercase()];
            if c != tag {
                *tag = c.clone();
            }
        });
    }
}

// ─ Site data ─────────────────────────────────────────────────────────────────

/// Change ids per entity.
#[derive(Default, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Objects {
    pub class: BTreeMap<String, Vec<usize>>,
    pub member: BTreeMap<String, BTreeMap<String, Vec<usize>>>,
    #[serde(rename = "Enum")]
    pub enm: BTreeMap<String, Vec<usize>>,
    pub enum_item: BTreeMap<String, BTreeMap<String, Vec<usize>>>,
    #[serde(rename = "Type")]
    pub typ: BTreeMap<String, Vec<TypeRef>>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct TypeRef {
    pub change: usize,
    pub prev: bool,
    pub field: Field,
    #[serde(rename = "Type")]
    pub kind: &'static str,
    pub index: i32,
    pub value: Type,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct SiteChange<'a> {
    update: usize,
    index: usize,
    #[serde(flatten)]
    change: &'a Change,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct SiteUpdate<'a> {
    #[serde(rename = "GUID")]
    guid: &'a str,
    date: DateTime<FixedOffset>,
    version: Version,
    changes_start: usize,
    changes_count: usize,
}

/// History laid out as flat lists, the way the site reads it.
#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct SiteHistory<'a> {
    object: &'a Objects,
    change: Vec<SiteChange<'a>>,
    update: Vec<SiteUpdate<'a>>,
}

impl History {
    /// Collects which changes apply to each entity.
    pub fn objects(&self) -> Objects {
        let mut objects = Objects::default();
        let mut dump = Dump::default();
        for (id, change) in self.updates.iter().flat_map(|u| &u.changes).enumerate() {
            let Action {
                typ,
                element,
                primary,
                secondary,
                ..
            } = &change.action;
            let removed = *typ == ActionType::Remove;
            match element {
                Element::Class => {
                    objects.class.entry(primary.clone()).or_default().push(id);
                    // losing the class matters to its members too
                    if let Some(class) = dump
                        .classes
                        .get(primary)
                        .filter(|c| removed && !c.members.is_empty())
                    {
                        let members = objects.member.entry(primary.clone()).or_default();
                        for name in class.members.keys() {
                            members.entry(name.clone()).or_default().push(id);
                        }
                    }
                }
                Element::Enum => {
                    objects.enm.entry(primary.clone()).or_default().push(id);
                    if let Some(enm) = dump
                        .enums
                        .get(primary)
                        .filter(|e| removed && !e.items.is_empty())
                    {
                        let items = objects.enum_item.entry(primary.clone()).or_default();
                        for name in enm.items.keys() {
                            items.entry(name.clone()).or_default().push(id);
                        }
                    }
                }
                Element::EnumItem => {
                    let items = objects.enum_item.entry(primary.clone()).or_default();
                    items.entry(secondary.clone()).or_default().push(id);
                }
                _ => {
                    let members = objects.member.entry(primary.clone()).or_default();
                    members.entry(secondary.clone()).or_default().push(id);
                }
            }
            for (prev, fields) in [(true, &change.prev), (false, &change.action.fields)] {
                fields.each_type(|field, param, index, value| {
                    // these have pages of their own
                    if value.category == "Class" || value.category == "Enum" {
                        return;
                    }
                    objects
                        .typ
                        .entry(value.name.clone())
                        .or_default()
                        .push(TypeRef {
                            change: id,
                            prev,
                            field,
                            kind: if param { "Parameter" } else { "Type" },
                            index,
                            value: value.clone(),
                        });
                });
            }
            patch(&mut dump, &change.action);
        }
        objects
    }

    pub fn for_site<'a>(&'a self, object: &'a Objects) -> SiteHistory<'a> {
        let mut change = vec![];
        let mut update = vec![];
        for (id, u) in self.updates.iter().enumerate() {
            update.push(SiteUpdate {
                guid: &u.guid,
                date: u.date,
                version: u.version,
                changes_start: change.len(),
                changes_count: u.changes.len(),
            });
            let changes = u.changes.iter().enumerate();
            change.extend(changes.map(|(index, change)| SiteChange {
                update: id,
                index,
                change,
            }));
        }
        SiteHistory {
            object,
            change,
            update,
        }
    }
}

// ─ Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefers_canonical_tags() {
        assert!(is_better("writeonly", "WriteOnly"));
        assert!(is_better("writeOnly", "Writeonly"));
        assert!(!is_better("Writeonly", "writeOnly"));
        assert!(!is_better("WriteOnly", "Writeonly"));
    }

    fn write_archive(dir: &Path, builds: &[(&str, u32, &str)]) {
        let list: Vec<_> = builds
            .iter()
            .map(|(guid, day, _)| {
                serde_json::json!({"GUID": guid, "Date": format!("2020-01-{day:02}T00:00:00Z"), "Version": "0.1.0.1"})
            })
            .collect();
        std::fs::create_dir_all(dir.join("g")).unwrap();
        std::fs::write(dir.join("groups.json"), r#"["g"]"#).unwrap();
        let md = serde_json::json!({"Files": ["API-Dump.json"], "Builds": list});
        std::fs::write(dir.join("g/metadata.json"), md.to_string()).unwrap();
        for (guid, _, classes) in builds {
            let build = dir.join("g/builds").join(guid);
            std::fs::create_dir_all(&build).unwrap();
            let names: Vec<_> = classes
                .split(' ')
                .map(|c| serde_json::json!({"Name": c}))
                .collect();
            let dump = serde_json::json!({"Version": 1, "Classes": names, "Enums": []});
            std::fs::write(build.join("API-Dump.json"), dump.to_string()).unwrap();
        }
    }

    #[test]
    fn rechecks_recent_builds() {
        let dir = tempfile::tempdir().unwrap();
        let archive = Archive::new(dir.path().to_str().unwrap());
        let json = |h: &History| serde_json::to_string(h).unwrap();

        write_archive(dir.path(), &[("a", 1, "A"), ("b", 2, "A"), ("c", 3, "A C")]);
        let old = History::default().merge(&archive, 0).unwrap();
        write_archive(
            dir.path(),
            &[("a", 1, "A"), ("b", 2, "A B"), ("c", 3, "A C")],
        );
        let fresh = History::default().merge(&archive, 0).unwrap();
        assert_ne!(json(&old), json(&fresh));
        assert_eq!(json(&old.merge(&archive, 2).unwrap()), json(&fresh));
    }

    #[test]
    fn refuses_to_lose_builds() {
        let dir = tempfile::tempdir().unwrap();
        let archive = Archive::new(dir.path().to_str().unwrap());
        write_archive(dir.path(), &[("a", 1, "A"), ("b", 2, "A B")]);
        let history = History::default().merge(&archive, 0).unwrap();
        write_archive(dir.path(), &[("a", 1, "A")]);
        assert!(history.merge(&archive, 1).is_err());
    }

    #[test]
    fn incremental_matches_fresh() {
        let dir = tempfile::tempdir().unwrap();
        let archive = Archive::new(dir.path().to_str().unwrap());
        let all = [
            ("a", 1, "A B"),
            ("b", 2, "A"),
            ("c", 3, "A C"),
            ("d", 4, "B C D"),
        ];
        let json = |h: &History| serde_json::to_string(h).unwrap();

        write_archive(dir.path(), &all);
        let fresh = History::default().merge(&archive, 0).unwrap();

        // appended
        write_archive(dir.path(), &all[..2]);
        let part = History::default().merge(&archive, 0).unwrap();
        write_archive(dir.path(), &all);
        assert_eq!(json(&part.merge(&archive, 0).unwrap()), json(&fresh));

        // inserted in the middle, with the known builds no longer around
        write_archive(dir.path(), &[all[0], all[1], all[3]]);
        let part = History::default().merge(&archive, 0).unwrap();
        write_archive(dir.path(), &all);
        std::fs::remove_dir_all(dir.path().join("g/builds/a")).unwrap();
        std::fs::remove_dir_all(dir.path().join("g/builds/d")).unwrap();
        assert_eq!(json(&part.merge(&archive, 0).unwrap()), json(&fresh));
    }
}
