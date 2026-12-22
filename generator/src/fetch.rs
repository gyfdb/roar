//! Pulls folders out of big repositories without cloning all of it.

use std::path::Path;
use std::process::Command;

use anyhow::{Context, Result, ensure};

/// Checks out only the given folders of a repository's default branch.
pub fn checkout(url: &str, into: &Path, folders: &[&str]) -> Result<()> {
    println!("fetching {url}");
    let git = |dir: Option<&Path>, args: &[&str]| -> Result<()> {
        let mut cmd = Command::new("git");
        if let Some(dir) = dir {
            cmd.arg("-C").arg(dir);
        }
        let status = cmd
            .args(args)
            .status()
            .context("run git, is it installed?")?;
        ensure!(status.success(), "git {} failed", args.join(" "));
        Ok(())
    };
    let path = into.to_str().context("folder isn't unicode")?;
    git(
        None,
        &[
            "clone",
            "-q",
            "-n",
            "--depth=1",
            "--filter=tree:0",
            url,
            path,
        ],
    )?;
    git(
        Some(into),
        &[&["sparse-checkout", "set", "--no-cone"], folders].concat(),
    )?;
    git(Some(into), &["checkout", "-q"])
}
