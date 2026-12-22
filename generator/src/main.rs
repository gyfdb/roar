mod archive;
mod diff;
mod docs;
mod dump;
mod fetch;
mod history;
mod icons;
mod index;
mod luau;
mod search;

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use anyhow::{Context, Result};
use clap::Parser;
use serde::Serialize;

use archive::Archive;
use history::History;
use index::Index;

/// How many of the latest builds to get again, in case their dump got fixed.
const RECHECK: usize = 8;

/// Generates the data behind the site.
#[derive(Parser)]
struct Args {
    /// Where the build archive's data is, a folder or URL
    #[arg(
        long,
        default_value = "https://raw.githubusercontent.com/setup-rbxcdn/build-archive/master/data"
    )]
    archive: String,
    /// Where the engine docs are, a folder (content/en-us/reference/engine) or git URL
    #[arg(long, default_value = "https://github.com/Roblox/creator-docs")]
    docs: String,
    /// Where Studio's icons are, a folder (QtResources/icons) or git URL
    #[arg(
        long,
        default_value = "https://github.com/MaximumADHD/Roblox-Client-Tracker"
    )]
    icons: String,
    /// Project folder to write into
    #[arg(long, default_value = ".")]
    root: PathBuf,
    /// Don't fetch anything, only rebuild from what's already here
    #[arg(long)]
    offline: bool,
    /// Start over instead of using the stored history
    #[arg(long)]
    fresh: bool,
}

fn write(path: &Path, data: &[u8]) -> Result<()> {
    fs::create_dir_all(path.parent().unwrap())?;
    fs::write(path, data).with_context(|| format!("write {}", path.display()))
}

fn write_json(path: &Path, value: &impl Serialize) -> Result<()> {
    write(path, &serde_json::to_vec(value)?)
}

/// Resolves a source to a folder, fetching it first if it's a URL.
fn source(from: &str, tmp: &Path, base: &str, folders: &[&str]) -> Result<PathBuf> {
    if !from.starts_with("http") {
        return Ok(from.into());
    }
    let folders: Vec<_> = folders.iter().map(|f| format!("{base}/{f}")).collect();
    fetch::checkout(
        from,
        tmp,
        &folders.iter().map(String::as_str).collect::<Vec<_>>(),
    )?;
    Ok(tmp.join(base))
}

fn main() -> Result<()> {
    let args = Args::parse();
    let start = Instant::now();
    let data = args.root.join("data");
    fs::create_dir_all(&data)?;

    let stored = data.join("history.json.gz");
    let mut history = if args.fresh {
        History::default()
    } else {
        History::read(&stored)?
    };
    if !args.offline {
        let before = serde_json::to_vec(&history)?;
        history = history.merge(&Archive::new(&args.archive), RECHECK)?;
        if before != serde_json::to_vec(&history)? {
            history.write(&stored)?;
        }
    }
    anyhow::ensure!(
        !history.updates.is_empty(),
        "there's no history to generate from"
    );

    history.normalize_tags();
    let objects = history.objects();
    let dump = history.retained();
    let index = Index::build(&history, &objects, &dump);
    write_json(&data.join("History.json"), &history.for_site(&objects))?;
    write_json(&data.join("Dump.json"), &dump)?;
    write_json(&data.join("Index.json"), &index)?;
    write(
        &args.root.join("public/search.db"),
        &search::encode(&index, &dump)?,
    )?;

    if !args.offline {
        let tmp = tempfile::tempdir()?;
        let folders = ["classes", "enums"];
        let engine = source(
            &args.docs,
            &tmp.path().join("docs"),
            "content/en-us/reference/engine",
            &folders,
        )?;
        write_json(&data.join("Docs.json"), &docs::render(&engine, &index)?)?;

        let folders = ["Light/Roblox/16/3x", "Dark/Roblox/16/3x"];
        let icons = source(
            &args.icons,
            &tmp.path().join("icons"),
            "QtResources/icons",
            &folders,
        )?;
        let [light, dark] = folders.map(|f| icons.join(f));
        let classes = index
            .class
            .iter()
            .map(|(name, class)| (name.as_str(), class.superclasses.as_slice()));
        let picked = icons::prepare([&light, &dark], &args.root.join("public/icons"), classes)?;
        write_json(&data.join("Icons.json"), &picked)?;
    }

    println!("done in {:.1}s", start.elapsed().as_secs_f32());
    Ok(())
}
