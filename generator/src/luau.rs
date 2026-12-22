//! Just enough of a Luau lexer to color code samples.

const KEYWORDS: [&str; 24] = [
    "and", "break", "continue", "do", "else", "elseif", "end", "export", "false", "for",
    "function", "if", "in", "local", "nil", "not", "or", "repeat", "return", "then", "true",
    "type", "until", "while",
];
const GLOBALS: [&str; 31] = [
    "Instance",
    "Enum",
    "assert",
    "bit32",
    "buffer",
    "coroutine",
    "debug",
    "error",
    "game",
    "getmetatable",
    "ipairs",
    "math",
    "next",
    "os",
    "pairs",
    "pcall",
    "print",
    "require",
    "script",
    "select",
    "self",
    "setmetatable",
    "string",
    "table",
    "task",
    "tonumber",
    "tostring",
    "typeof",
    "utf8",
    "warn",
    "workspace",
];

fn escape(out: &mut String, s: &str) {
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            c => out.push(c),
        }
    }
}

/// Length of a long bracket such as `[==[ ]==]` at the start of s.
fn long_bracket(s: &str) -> Option<usize> {
    let level = s
        .strip_prefix('[')?
        .bytes()
        .take_while(|b| *b == b'=')
        .count();
    if s.as_bytes().get(level + 1) != Some(&b'[') {
        return None;
    }
    let close = format!("]{}]", "=".repeat(level));
    Some(s.find(&close).map_or(s.len(), |i| i + close.len()))
}

/// Returns the class and length of the token at the start of s.
fn token(s: &str) -> (&'static str, usize) {
    let first = s.chars().next().unwrap();
    let word = |c: char| c.is_alphanumeric() || c == '_';
    let run = |f: &dyn Fn(char) -> bool| s.find(|c| !f(c)).unwrap_or(s.len());

    if let Some(rest) = s.strip_prefix("--") {
        let len = long_bracket(rest).unwrap_or_else(|| rest.find('\n').unwrap_or(rest.len()));
        return ("c", len + 2);
    }
    if let Some(len) = long_bracket(s) {
        return ("s", len);
    }
    if matches!(first, '"' | '\'' | '`') {
        let mut escaped = false;
        for (i, c) in s.char_indices().skip(1) {
            match c {
                _ if escaped => escaped = false,
                '\\' => escaped = true,
                '\n' if first != '`' => return ("s", i),
                c if c == first => return ("s", i + 1),
                _ => {}
            }
        }
        return ("s", s.len());
    }
    if first.is_ascii_digit() {
        return ("m", run(&|c| word(c) || c == '.'));
    }
    if word(first) {
        let len = run(&word);
        let class = match &s[..len] {
            w if KEYWORDS.contains(&w) => "k",
            w if GLOBALS.contains(&w) => "nb",
            _ => "",
        };
        return (class, len);
    }
    ("", first.len_utf8())
}

/// Renders a code block. Only Lua gets colors.
pub fn highlight(code: &str, lang: &str) -> String {
    let mut out = String::from("<pre class=\"code\"><code>");
    if !matches!(lang.trim(), "lua" | "luau") {
        escape(&mut out, code);
    } else {
        let mut rest = code;
        while !rest.is_empty() {
            let (class, len) = token(rest);
            if class.is_empty() {
                escape(&mut out, &rest[..len]);
            } else {
                out.push_str(&format!("<span class=\"_{class}\">"));
                escape(&mut out, &rest[..len]);
                out.push_str("</span>");
            }
            rest = &rest[len..];
        }
    }
    out.push_str("</code></pre>\n");
    out
}

// ─ Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colors_lua() {
        let html = highlight(
            "local x = \"a\\\"<\" -- é\n--[[ b\n]]print(0x1F, [=[ ]] ]=])",
            "lua",
        );
        assert_eq!(
            html,
            "<pre class=\"code\"><code><span class=\"_k\">local</span> x = <span class=\"_s\">\"a\\\"&lt;\"</span> \
             <span class=\"_c\">-- é</span>\n<span class=\"_c\">--[[ b\n]]</span><span class=\"_nb\">print</span>(\
             <span class=\"_m\">0x1F</span>, <span class=\"_s\">[=[ ]] ]=]</span>)</code></pre>\n"
        );
        assert_eq!(
            highlight("local", ""),
            "<pre class=\"code\"><code>local</code></pre>\n"
        );
        // unterminated stuff shouldn't go out of bounds
        for code in ["--[[", "[[", "'", "'\\", "`\n", "--"] {
            highlight(code, "lua");
        }
    }
}
