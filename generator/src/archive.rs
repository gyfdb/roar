//! Reads the build archive format, either from disk or over HTTP.
//!
//! See <https://github.com/RobloxAPI/build-archive>

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use chrono::{DateTime, FixedOffset};
use serde::{Deserialize, Serialize};

const API_DUMP: &str = "API-Dump.json";
const FULL_API_DUMP: &str = "Full-API-Dump.json";

// ─ Versions ──────────────────────────────────────────────────────────────────

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Version {
    #[serde(rename = "Gen")]
    pub generation: u32,
    pub version: u32,
    pub patch: u32,
    pub commit: u32,
}

impl Version {
    /// Accepts both "0.123.1.123456" and "0, 123, 1, 123456".
    pub fn parse(s: &str) -> Option<Version> {
        let mut parts = s.split(['.', ',']).map(|p| p.trim().parse().ok());
        let version = Version {
            generation: parts.next()??,
            version: parts.next()??,
            patch: parts.next()??,
            commit: parts.next()??,
        };
        parts.next().is_none().then_some(version)
    }
}

impl std::fmt::Display for Version {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(
            f,
            "{}.{}.{}.{}",
            self.generation, self.version, self.patch, self.commit
        )
    }
}

// ─ Builds ────────────────────────────────────────────────────────────────────

#[derive(Clone, Debug)]
pub struct Build {
    pub guid: String,
    pub date: DateTime<FixedOffset>,
    pub version: Version,
    path: String, // relative path to the build's dump
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Metadata {
    files: Vec<String>,
    builds: Vec<RawBuild>,
    #[serde(default)]
    missing: HashMap<String, HashSet<String>>,
}

#[derive(Deserialize)]
struct RawBuild {
    #[serde(rename = "GUID")]
    guid: String,
    #[serde(rename = "Date")]
    date: DateTime<FixedOffset>,
    #[serde(rename = "Version")]
    version: String,
}

enum Source {
    Dir(PathBuf),
    Http { base: String, agent: ureq::Agent },
}

pub struct Archive {
    source: Source,
}

impl Archive {
    pub fn new(source: &str) -> Archive {
        let source = if source.starts_with("http://") || source.starts_with("https://") {
            let config = ureq::Agent::config_builder()
                .timeout_global(Some(Duration::from_secs(120)))
                .build();
            Source::Http {
                base: source.trim_end_matches('/').into(),
                agent: config.into(),
            }
        } else {
            Source::Dir(source.into())
        };
        Archive { source }
    }

    fn read(&self, path: &str) -> Result<Vec<u8>> {
        match &self.source {
            Source::Dir(dir) => {
                std::fs::read(dir.join(path)).with_context(|| format!("read {path}"))
            }
            Source::Http { base, agent } => {
                let url = format!("{base}/{path}");
                let mut last = anyhow!("fetch {url}");
                for attempt in 0..4 {
                    if attempt > 0 {
                        std::thread::sleep(Duration::from_secs(1 << attempt));
                    }
                    let body = agent
                        .get(&url)
                        .call()
                        .and_then(|mut r| r.body_mut().with_config().limit(64 << 20).read_to_vec());
                    match body {
                        Ok(body) => return Ok(body),
                        // it's not going to appear by asking again
                        Err(ureq::Error::StatusCode(404)) => bail!("{url} not found"),
                        Err(err) => last = anyhow!("fetch {url}: {err}"),
                    }
                }
                Err(last)
            }
        }
    }

    /// Returns every build that has an API dump, ordered by date.
    pub fn builds(&self) -> Result<Vec<Build>> {
        let groups: Vec<String> = serde_json::from_slice(&self.read("groups.json")?)?;
        let mut builds = vec![];
        for group in groups {
            let path = format!("{group}/metadata.json");
            let md: Metadata = serde_json::from_slice(&self.read(&path)?)
                .with_context(|| format!("decode {path}"))?;
            for build in md.builds {
                let missing = md.missing.get(&build.guid);
                let has = |name: &str| {
                    md.files.iter().any(|f| f == name) && !missing.is_some_and(|m| m.contains(name))
                };
                // the full dump is preferred when there is one
                let Some(file) = [FULL_API_DUMP, API_DUMP].into_iter().find(|f| has(f)) else {
                    continue;
                };
                builds.push(Build {
                    path: format!("{group}/builds/{}/{file}", build.guid),
                    version: Version::parse(&build.version).with_context(|| {
                        format!("bad version {:?} for {}", build.version, build.guid)
                    })?,
                    guid: build.guid,
                    date: build.date,
                });
            }
        }
        builds.sort_by_key(|b| b.date);

        // builds can be redeployed, only the first counts
        let mut seen = HashSet::new();
        builds.retain(|b| seen.insert(b.guid.clone()));
        Ok(builds)
    }

    /// Returns the content of a build's API dump.
    pub fn dump(&self, build: &Build) -> Result<Vec<u8>> {
        self.read(&build.path)
    }
}

// ─ Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_versions() {
        let v = Version {
            generation: 0,
            version: 751,
            patch: 0,
            commit: 7511598,
        };
        assert_eq!(Version::parse("0.751.0.7511598"), Some(v));
        assert_eq!(Version::parse("0, 751, 0, 7511598"), Some(v));
        assert_eq!(Version::parse("0.751.0"), None);
        assert_eq!(Version::parse("0.751.0.1.2"), None);
    }
}
