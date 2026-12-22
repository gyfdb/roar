//! Picks out and touches up the Studio icons the site uses.

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter};
use std::path::Path;

use anyhow::{Context, Result, ensure};

const THEMES: [&str; 2] = ["light", "dark"];
const FALLBACK: &str = "Placeholder";

/// Icon names for the light and dark theme.
pub type Icon = [String; 2];

// ─ Images ────────────────────────────────────────────────────────────────────
struct Image {
    width: usize,
    height: usize,
    data: Vec<u8>, // RGBA
}

impl Image {
    fn read(path: &Path) -> Result<Self> {
        let file = File::open(path).with_context(|| format!("open {}", path.display()))?;
        let mut decoder = png::Decoder::new(BufReader::new(file));
        decoder.set_transformations(
            png::Transformations::normalize_to_color8() | png::Transformations::ALPHA,
        );
        let mut reader = decoder.read_info()?;
        let mut data = vec![0; reader.output_buffer_size().context("icon is too big")?];
        let info = reader.next_frame(&mut data)?;
        ensure!(
            info.color_type == png::ColorType::Rgba,
            "{} isn't in color",
            path.display()
        );
        data.truncate(info.buffer_size());
        Ok(Self {
            width: info.width as usize,
            height: info.height as usize,
            data,
        })
    }

    fn write(&self, path: &Path) -> Result<()> {
        let mut encoder = png::Encoder::new(
            BufWriter::new(File::create(path)?),
            self.width as u32,
            self.height as u32,
        );
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_compression(png::Compression::High);
        encoder.write_header()?.write_image_data(&self.data)?;
        Ok(())
    }

    fn map(mut self, f: impl Fn([f32; 3]) -> [f32; 3]) -> Self {
        for px in self.data.as_chunks_mut::<4>().0 {
            let rgb = f([px[0], px[1], px[2]].map(|c| c as f32 / 255.0));
            for (to, from) in px.iter_mut().zip(rgb) {
                *to = (from.clamp(0.0, 1.0) * 255.0).round() as u8;
            }
        }
        self
    }

    fn shift_hue(self, degrees: f32) -> Self {
        self.map(|rgb| {
            let [h, s, l] = to_hsl(rgb);
            to_rgb([(h + degrees / 360.0).rem_euclid(1.0), s, l])
        })
    }

    /// Repaints everything in one hue, keeping the lightness.
    fn colorize(self, degrees: f32, brighten: f32) -> Self {
        self.map(|rgb| to_rgb([degrees / 360.0, 1.0, to_hsl(rgb)[2]]).map(|c| c + brighten))
    }

    /// Draws another image over the bottom left corner at half its size.
    fn badge(mut self, over: &Image) -> Self {
        let (w, h) = (over.width / 2, over.height / 2);
        for y in 0..h.min(self.height) {
            for x in 0..w.min(self.width) {
                // average the 2x2 block, weighted by alpha
                let mut sum = [0.0f32; 4];
                for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                    let i = ((y * 2 + dy) * over.width + x * 2 + dx) * 4;
                    let a = over.data[i + 3] as f32 / 255.0;
                    for (sum, &c) in sum.iter_mut().zip(&over.data[i..i + 3]) {
                        *sum += c as f32 * a;
                    }
                    sum[3] += a;
                }
                let top = sum[3] / 4.0;
                let i = ((self.height - h + y) * self.width + x) * 4;
                let bottom = self.data[i + 3] as f32 / 255.0 * (1.0 - top);
                let alpha = top + bottom;
                if alpha > 0.0 {
                    for (c, sum) in self.data[i..i + 3].iter_mut().zip(sum) {
                        *c = ((sum / 4.0 + *c as f32 * bottom) / alpha).round() as u8;
                    }
                }
                self.data[i + 3] = (alpha * 255.0).round() as u8;
            }
        }
        self
    }
}

fn to_hsl([r, g, b]: [f32; 3]) -> [f32; 3] {
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let (l, d) = ((max + min) / 2.0, max - min);
    if d == 0.0 {
        return [0.0, 0.0, l];
    }
    let s = if l < 0.5 {
        d / (max + min)
    } else {
        d / (2.0 - max - min)
    };
    let h = if max == r {
        (g - b) / d
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    [(h / 6.0).rem_euclid(1.0), s, l]
}

fn to_rgb([h, s, l]: [f32; 3]) -> [f32; 3] {
    let a = s * l.min(1.0 - l);
    [0.0, 8.0, 4.0].map(|n: f32| {
        let k = (n + h * 12.0) % 12.0;
        l - a * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0)
    })
}

// ─ Picking ───────────────────────────────────────────────────────────────────
/// Writes the icons for each kind of entity, prefixed with _ to not clash with classes.
fn write_kinds(from: [&Path; 2], to: [&Path; 2]) -> Result<()> {
    for theme in 0..2 {
        let read = |name: &str| Image::read(&from[theme].join(format!("{name}.png")));
        let write = |image: Image, name: &str| image.write(&to[theme].join(format!("_{name}.png")));

        // events are purple for some reason, shift them to yellow
        let event = || Ok::<_, anyhow::Error>(read("ACEvent")?.shift_hue([130.0, 115.0][theme]));
        write(read("ACProperty")?, "Property")?;
        write(read("ACFunction")?, "Function")?;
        write(event()?, "Event")?;

        let lock = read("Logpoint")?;
        write(read("ACProperty")?.badge(&lock), "ProtectedProperty")?;
        write(read("ACFunction")?.badge(&lock), "ProtectedFunction")?;
        write(event()?.badge(&lock), "ProtectedEvent")?;

        // the dark ones don't recolor well, so both come from light
        for (name, out) in [("Enum", "Enum"), ("EnumMember", "EnumItem")] {
            let image = Image::read(&from[0].join(format!("{name}.png")))?;
            write(image.colorize(35.0, [0.1, 0.2][theme]), out)?;
        }

        write(read("ACCodeSnippet")?, "DataType")?;
        write(read("Group")?, "Group")?;
        write(read("Value")?, "Primitive")?;
    }
    Ok(())
}

/// Copies the icons that are needed, and returns which one each class uses.
/// Classes without their own icon use the one of their closest superclass.
pub fn prepare<'a>(
    from: [&Path; 2],
    out: &Path,
    classes: impl Iterator<Item = (&'a str, &'a [String])>,
) -> Result<BTreeMap<&'a str, Icon>> {
    if out.exists() {
        fs::remove_dir_all(out)?;
    }
    let to = THEMES.map(|theme| out.join(theme));
    for dir in &to {
        fs::create_dir_all(dir)?;
    }
    write_kinds(from, [&to[0], &to[1]])?;

    let mut available: [BTreeSet<String>; 2] = Default::default();
    for (set, dir) in available.iter_mut().zip(from) {
        for file in fs::read_dir(dir)? {
            if let Some(name) = file?
                .file_name()
                .to_str()
                .and_then(|n| n.strip_suffix(".png"))
            {
                set.insert(name.into());
            }
        }
    }

    let picked: BTreeMap<_, Icon> = classes
        .map(|(class, superclasses)| {
            let pick = |set: &BTreeSet<String>| {
                std::iter::once(class)
                    .chain(superclasses.iter().map(String::as_str))
                    .find(|name| set.contains(*name))
                    .unwrap_or(FALLBACK)
                    .to_string()
            };
            (class, [pick(&available[0]), pick(&available[1])])
        })
        .collect();
    for theme in 0..2 {
        let used: BTreeSet<_> = picked.values().map(|icon| icon[theme].as_str()).collect();
        for name in used {
            let file = format!("{name}.png");
            fs::copy(from[theme].join(&file), to[theme].join(&file))?;
        }
    }
    Ok(picked)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hsl_round_trips() {
        for rgb in [
            [0.1, 0.5, 0.9],
            [1.0, 0.0, 0.0],
            [0.3, 0.3, 0.3],
            [0.9, 0.2, 0.8],
        ] {
            let back = to_rgb(to_hsl(rgb));
            assert!(
                rgb.iter().zip(back).all(|(a, b)| (a - b).abs() < 1e-4),
                "{rgb:?} {back:?}"
            );
        }
    }

    #[test]
    fn badge_goes_bottom_left() {
        let base = Image {
            width: 4,
            height: 4,
            data: [0, 0, 0, 255].repeat(16),
        };
        let over = Image {
            width: 4,
            height: 4,
            data: [255, 255, 255, 255].repeat(16),
        };
        let out = base.badge(&over).data;
        let white: Vec<_> = out
            .chunks(4)
            .enumerate()
            .filter(|(_, p)| p[0] == 255)
            .map(|(i, _)| i)
            .collect();
        assert_eq!(white, [8, 9, 12, 13]);
    }
}
