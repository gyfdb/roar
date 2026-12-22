//! Renders Roblox's documentation for use within pages.
//!
//! See <https://github.com/Roblox/creator-docs>

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use comrak::nodes::{AstNode, NodeCode, NodeLink, NodeValue};
use comrak::{Arena, Options, format_html, parse_document};
use lol_html::{RewriteStrSettings, element, rewrite_str};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::index::Index;
use crate::luau;

const DOCS_URL: &str = "https://create.roblox.com/docs";
const IMAGE_URL: &str = "https://prod.docsiteassets.roblox.com";

// ─ Output ────────────────────────────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Doc {
    #[serde(skip_serializing_if = "String::is_empty")]
    summary: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    description: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    deprecation_message: String,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Docs {
    class: BTreeMap<String, Doc>,
    member: BTreeMap<String, BTreeMap<String, Doc>>,
    #[serde(rename = "Enum")]
    enm: BTreeMap<String, Doc>,
    enum_item: BTreeMap<String, BTreeMap<String, Doc>>,
}

// ─ Source ────────────────────────────────────────────────────────────────────

/// Any of the things that can have docs. Data that's already in the API dump is
/// ignored.
#[derive(Deserialize)]
struct Raw {
    name: String,
    summary: Option<String>,
    description: Option<String>,
    deprecation_message: Option<String>,

    // Class
    #[serde(default)]
    properties: Option<Vec<Raw>>,
    #[serde(default)]
    methods: Option<Vec<Raw>>,
    #[serde(default)]
    events: Option<Vec<Raw>>,
    #[serde(default)]
    callbacks: Option<Vec<Raw>>,

    // Enum
    #[serde(default)]
    items: Option<Vec<Raw>>,
}

fn read(dir: &Path) -> Result<Vec<Raw>> {
    let mut paths: Vec<PathBuf> = std::fs::read_dir(dir)
        .with_context(|| format!("read {}", dir.display()))?
        .map(|e| Ok(e?.path()))
        .collect::<Result<_>>()?;
    paths.retain(|p| p.extension().is_some_and(|e| e == "yaml"));
    paths
        .par_iter()
        .map(|path| {
            let text = std::fs::read_to_string(path)?;
            serde_yaml_ng::from_str(&text).with_context(|| format!("decode {}", path.display()))
        })
        .collect()
}

/// Renders everything in the engine folder of the docs.
pub fn render(engine: &Path, index: &Index) -> Result<Docs> {
    let mut docs = Docs::default();

    let classes = read(&engine.join("classes"))?
        .into_par_iter()
        .map(|mut class| {
            let page = format!("/reference/engine/classes/{}", class.name);
            let ctx = |level| Renderer {
                index,
                page: &page,
                level,
            };
            let members = [
                &mut class.properties,
                &mut class.methods,
                &mut class.events,
                &mut class.callbacks,
            ]
            .into_iter()
            .flat_map(|list| list.take().unwrap_or_default())
            .map(|m| {
                // names are written like Part.Shape and Part:Resize
                let name = m
                    .name
                    .split_once(['.', ':'])
                    .map_or(m.name.as_str(), |(_, n)| n);
                (name.to_string(), ctx(3).doc(&m, 3))
            })
            .collect();
            (class.name.clone(), ctx(1).doc(&class, 2), members)
        });
    for (name, doc, members) in classes.collect::<Vec<(_, _, BTreeMap<_, _>)>>() {
        docs.class.insert(name.clone(), doc);
        docs.member.insert(name, members);
    }

    let enums = read(&engine.join("enums"))?.into_par_iter().map(|mut enm| {
        let page = format!("/reference/engine/enums/{}", enm.name);
        let ctx = |level| Renderer {
            index,
            page: &page,
            level,
        };
        let items = enm.items.take().unwrap_or_default();
        let items = items
            .iter()
            .map(|i| (i.name.clone(), ctx(0).doc(i, 0)))
            .collect();
        (enm.name.clone(), ctx(1).doc(&enm, 2), items)
    });
    for (name, doc, items) in enums.collect::<Vec<(_, _, BTreeMap<_, _>)>>() {
        docs.enm.insert(name.clone(), doc);
        docs.enum_item.insert(name, items);
    }
    Ok(docs)
}

// ─ Links ─────────────────────────────────────────────────────────────────────

/// Resolves a link relative to a page of the docs. Returns None for links that
/// already go somewhere.
fn resolve(page: &str, link: &str, image: bool) -> Option<String> {
    if link.starts_with('#') || link.starts_with("//") || link.is_empty() {
        return None;
    }
    let scheme = link.split(['/', '?', '#']).next().unwrap_or("");
    if scheme.contains(':') {
        return None;
    }
    let (path, fragment) = match link.split_once('#') {
        Some((p, f)) => (p, format!("#{f}")),
        None => (link, String::new()),
    };
    let mut path = path;
    if !image && let Some(p) = path.strip_suffix(".md") {
        path = p.strip_suffix("/index").unwrap_or(p);
    }

    let mut parts: Vec<&str> = vec![];
    if !path.starts_with('/') {
        parts.extend(page.split('/').filter(|p| !p.is_empty()));
        parts.pop();
    }
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            p => parts.push(p),
        }
    }
    let base = if image { IMAGE_URL } else { DOCS_URL };
    Some(format!("{base}/{}{fragment}", parts.join("/")))
}

enum Reference {
    Link { text: String, href: String },
    Text(String),
}

/// Parses the link syntax used in code spans, like `Class.Part.Shape|shape`.
fn reference(index: &Index, code: &str) -> Option<Reference> {
    if code.contains('\n') {
        return None;
    }
    let (target, sub) = match code.split_once('|') {
        Some((t, s)) => (t, Some(s)),
        None => (code, None),
    };
    let word = |s: &str| {
        s.len()
            - s.trim_start_matches(|c: char| c.is_alphanumeric() || c == '_')
                .len()
    };
    let (kind, text) = target.split_once('.')?;
    let prim = &text[..word(text)];
    if kind.is_empty() || word(kind) != kind.len() || prim.is_empty() {
        return None;
    }
    let sec = text[prim.len()..]
        .strip_prefix(['.', ':'])
        .map_or("", |s| &s[..word(s)]);

    let anchor = |prefix: &str| {
        if sec.is_empty() {
            String::new()
        } else {
            format!("#{prefix}{sec}")
        }
    };
    let engine = |dir: &str| format!("{DOCS_URL}/reference/engine/{dir}/{prim}{}", anchor(""));
    let (text, href) = match kind {
        "Class" if index.class.contains_key(prim) => {
            // not everything in the docs is in the dump
            let known = index.member.get(prim).is_some_and(|m| m.contains_key(sec));
            (
                text,
                format!(
                    "/class/{prim}{}",
                    if known {
                        anchor("member-")
                    } else {
                        String::new()
                    }
                ),
            )
        }
        "Class" => (text, engine("classes")),
        "Datatype" if index.typ.contains_key(prim) => (text, format!("/type/{prim}")),
        "Datatype" => (text, engine("datatypes")),
        "Enum" if index.enm.contains_key(prim) => (text, format!("/enum/{prim}")),
        "Enum" => (text, engine("enums")),
        "Global" => (
            text[prim.len()..].trim_start_matches(['.', ':']),
            engine("globals"),
        ),
        "Library" => (text, engine("libraries")),
        _ => return None,
    };
    Some(match sub {
        Some("no-link") => Reference::Text(target.into()),
        Some(sub) if !sub.is_empty() => Reference::Link {
            text: sub.into(),
            href,
        },
        _ => Reference::Link {
            text: text.into(),
            href,
        },
    })
}

// ─ Rendering ─────────────────────────────────────────────────────────────────

struct Renderer<'a> {
    index: &'a Index,
    page: &'a str, // path of the page on the real docs site
    level: u8,     // heading level of the section it goes in, 0 to leave alone
}

fn each_node<'a>(node: &'a AstNode<'a>, visit: &mut impl FnMut(&'a AstNode<'a>)) {
    visit(node);
    for child in node.children() {
        each_node(child, visit);
    }
}

impl Renderer<'_> {
    fn doc(&self, raw: &Raw, desc_level: u8) -> Doc {
        let desc = Renderer {
            level: desc_level,
            ..*self
        };
        let text = |s: &Option<String>| s.clone().unwrap_or_default();
        Doc {
            summary: self.html(&text(&raw.summary)),
            description: desc.html(&text(&raw.description)),
            deprecation_message: Renderer { level: 0, ..*self }
                .html(&text(&raw.deprecation_message)),
        }
    }

    fn html(&self, markdown: &str) -> String {
        if markdown.trim().is_empty() {
            return String::new();
        }
        let mut options = Options::default();
        options.extension.table = true;
        options.extension.strikethrough = true;
        options.extension.autolink = true;
        options.extension.tasklist = true;
        // docs are full of bare HTML, and Roblox wrote it so it's fine
        options.render.unsafe_ = true;

        let arena = Arena::new();
        let root = parse_document(&arena, markdown, &options);

        let mut nodes = vec![];
        each_node(root, &mut |n| nodes.push(n));
        let top = nodes.iter().filter_map(|n| match n.data.borrow().value {
            NodeValue::Heading(h) => Some(h.level),
            _ => None,
        });
        let top = top.min().unwrap_or(1);

        for node in nodes {
            let mut data = node.data.borrow_mut();
            match &mut data.value {
                // headings go under whichever section this ends up in
                NodeValue::Heading(h) if self.level > 0 => {
                    h.level = (h.level + self.level - top + 1).min(6);
                }
                NodeValue::Code(NodeCode { literal, .. }) => match reference(self.index, literal) {
                    Some(Reference::Link { text, href }) => {
                        data.value = NodeValue::Link(NodeLink {
                            url: href,
                            title: String::new(),
                        });
                        drop(data);
                        let text = arena.alloc(AstNode::from(NodeValue::Text(text)));
                        node.append(text);
                    }
                    Some(Reference::Text(text)) => *literal = text,
                    None => {}
                },
                NodeValue::CodeBlock(block) => {
                    let html = luau::highlight(block.literal.trim_end(), &block.info);
                    data.value = NodeValue::HtmlBlock(comrak::nodes::NodeHtmlBlock {
                        block_type: 6,
                        literal: html,
                    });
                }
                _ => {}
            }
        }

        let mut html = String::new();
        format_html(root, &options, &mut html).expect("write to string");

        // links are done after, since a lot of them are bare HTML
        let link = |el: &mut lol_html::html_content::Element, attr: &str, image: bool| {
            // the ones made above already point at this site
            let url = el.get_attribute(attr).filter(|u| {
                image
                    || !["/class/", "/enum/", "/type/"]
                        .iter()
                        .any(|p| u.starts_with(p))
            });
            if let Some(url) = url.and_then(|u| resolve(self.page, &u, image)) {
                el.set_attribute(attr, &url)?;
            }
            Ok(())
        };
        let settings = RewriteStrSettings {
            element_content_handlers: vec![
                element!("a[href]", |el| link(el, "href", false)),
                element!("img[src], video[src], source[src]", |el| link(
                    el, "src", true
                )),
                element!("img", |el| Ok(el.set_attribute("loading", "lazy")?)),
            ],
            ..RewriteStrSettings::new()
        };
        match rewrite_str(&html, settings) {
            Ok(html) => html.trim().to_string(),
            Err(err) => {
                println!("links in {}: {err}", self.page);
                html
            }
        }
    }
}

// ─ Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index::{Class, Member};

    fn index() -> Index {
        let mut index = Index::default();
        index.class.insert("Part".into(), Class::default());
        let shape = Member {
            class: "Part".into(),
            name: "Shape".into(),
            member_type: crate::dump::Element::Property,
            removed: false,
            related: vec![],
        };
        index
            .member
            .entry("Part".into())
            .or_default()
            .insert("Shape".into(), shape);
        index
    }

    fn html(markdown: &str) -> String {
        let index = index();
        Renderer {
            index: &index,
            page: "/reference/engine/classes/Part",
            level: 2,
        }
        .html(markdown)
    }

    #[test]
    fn links() {
        assert_eq!(
            html("`Class.Part.Shape`"),
            r#"<p><a href="/class/Part#member-Shape">Part.Shape</a></p>"#
        );
        assert_eq!(
            html("`Class.Part|a <part>`"),
            r#"<p><a href="/class/Part">a &lt;part&gt;</a></p>"#
        );
        assert_eq!(
            html("`Class.Part|no-link`"),
            "<p><code>Class.Part</code></p>"
        );
        assert_eq!(
            html("`Class.Nope`"),
            format!(r#"<p><a href="{DOCS_URL}/reference/engine/classes/Nope">Nope</a></p>"#)
        );
        assert_eq!(html("`a.b()`"), "<p><code>a.b()</code></p>");
        assert_eq!(
            html("[x](../../../parts/index.md#y)"),
            format!(r#"<p><a href="{DOCS_URL}/parts#y">x</a></p>"#)
        );
        assert_eq!(
            html("[x](https://a.com/b.md)"),
            r#"<p><a href="https://a.com/b.md">x</a></p>"#
        );
        assert_eq!(
            html(r#"<img src="/a.png">"#),
            format!(r#"<img src="{IMAGE_URL}/a.png" loading="lazy">"#)
        );
    }

    #[test]
    fn headings_go_under_the_section() {
        assert_eq!(html("#### A\n##### B"), "<h3>A</h3>\n<h4>B</h4>");
    }
}
