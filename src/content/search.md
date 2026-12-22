A search query is an expression made up of a number of **selectors**. When
searching, selectors are matched against each API entity, producing a list of
results.

Search results will be filtered by the current visibility settings.

*Details of the syntax are currently subject to change.*

*~~Crossed out~~ selectors are not yet implemented.*

## Name selectors
The name selectors are the most simple, comparing against the names of entities.

<dl>
<dt class="selector-term"><code id="selector-name-fuzzy">foo</code><a class="permalink" href="#selector-name-fuzzy"></a></dt>
<dt class="selector-term"><code id="selector-name-fuzzy-delimited">~foo~</code><a class="permalink" href="#selector-name-fuzzy-delimited"></a></dt>
<dd>

Selects entities whose name matches *foo*. Selection is case-insensitive, and
based on a fuzzy matching algorithm.

</dd>

<dt class="selector-term"><code id="selector-name-sub">'foo'</code><a class="permalink" href="#selector-name-sub"></a></dt>
<dd>

Selects entities whose name contains the case-sensitive sub-string *foo*.

</dd>

<dt class="selector-term"><code id="selector-name-exact">"foo"</code><a class="permalink" href="#selector-name-exact"></a></dt>
<dd>

Selects entities whose name is exactly equal to *foo*.

</dd>

<dt class="selector-term"><code id="selector-name-regexp">/foo/</code><a class="permalink" href="#selector-name-regexp"></a></dt>
<dd>

Selects entities whose name matches the regular expression */foo/*.

</dd>

<dt class="selector-term"><code id="selector-name-any">*</code><a class="permalink" href="#selector-name-any"></a></dt>
<dd>

Selects anything.

</dd>
</dl>

The name selectors are implemented as [string components](#string) that match
against entity names.

## Compound selector
The compound selector divides entity kinds into two categories. **Primary**
entities include classes, enums, and types. **Secondary** entities include
properties, functions, events, callbacks, and enum items.

<dl>
<dt class="selector-term"><code id="selector-compound">foo.bar</code><a class="permalink" href="#selector-compound"></a></dt>
<dd>

Selects only secondary entities whose primary name matches *foo* and secondary
name matches *bar*.

</dd>

<dt class="selector-term"><code id="selector-compound-primary">foo.</code><a class="permalink" href="#selector-compound-primary"></a></dt>
<dd>

Selects only primary entities whose name matches *foo*.

</dd>

<dt class="selector-term"><code id="selector-compound-secondary">.bar</code><a class="permalink" href="#selector-compound-secondary"></a></dt>
<dd>

Selects only secondary entities whose name matches *bar*.

</dd>
</dl>

Each component is a [string component](#string). That is, an expression like
`"foo"./bar/` is valid.

## Expressions
Multiple selectors can be combined to form complete logical expressions, with
AND, OR, and NOT operators.

<dl>
<dt class="selector-term"><code id="selector-op-and">foo bar</code><a class="permalink" href="#selector-op-and"></a></dt>
<dt class="selector-term"><code id="selector-op-and-alt">foo &amp;&amp; bar</code><a class="permalink" href="#selector-op-and-alt"></a></dt>
<dd>

Selects entities matching selector *foo* **and** *bar*. That is, whitespace (and
only whitespace) between two selectors is interpreted as an AND operator. For
clarity, the `&&` operator can be used instead.

</dd>

<dt class="selector-term"><code id="selector-op-or">foo, bar</code><a class="permalink" href="#selector-op-or"></a></dt>
<dt class="selector-term"><code id="selector-op-or-alt">foo || bar</code><a class="permalink" href="#selector-op-or-alt"></a></dt>
<dd>

Selects entities matching selector *foo* **or** *bar*. Either `,` or `||` can be
used to indicate an OR operator.

</dd>

<dt class="selector-term"><code id="selector-op-not">!foo</code><a class="permalink" href="#selector-op-not"></a></dt>
<dd>

Selects entities that do **not** match selector *foo*.

</dd>

<dt class="selector-term"><code id="selector-group">(foo, bar) (!fizz, buzz)</code><a class="permalink" href="#selector-group"></a></dt>
<dd>

Parentheses can be used to logically group selectors together.

</dd>
</dl>

### Precedence
Logical operators have the following precedence:
1. NOT
2. AND
3. OR

## Field selectors
Field selectors match against particular fields of an entity. They have the form
`field:value`. The *field* part is case-insensitive. The *value* part depends on
the field, but will usually be a [string](#string), [number](#number), or
[bool](#bool) component.

### Kind
The `is:` selector can be used to narrow down a search to certain entity kinds.
Kinds are case-insensitive.

<dl>
<dt class="selector-term"><code id="selector-is-class">is:class</code><a class="permalink" href="#selector-is-class"></a></dt>
<dd>

Selects only class entities.

</dd>

<dt class="selector-term"><code id="selector-is-property">is:property</code><a class="permalink" href="#selector-is-property"></a></dt>
<dd>

Selects only property entities.

</dd>

<dt class="selector-term"><code id="selector-is-function">is:function</code><a class="permalink" href="#selector-is-function"></a></dt>
<dd>

Selects only function entities.

</dd>

<dt class="selector-term"><code id="selector-is-event">is:event</code><a class="permalink" href="#selector-is-event"></a></dt>
<dd>

Selects only event entities.

</dd>

<dt class="selector-term"><code id="selector-is-callback">is:callback</code><a class="permalink" href="#selector-is-callback"></a></dt>
<dd>

Selects only callback entities.

</dd>

<dt class="selector-term"><code id="selector-is-enum">is:enum</code><a class="permalink" href="#selector-is-enum"></a></dt>
<dd>

Selects only enum entities.

</dd>

<dt class="selector-term"><code id="selector-is-enumitem">is:enumitem</code><a class="permalink" href="#selector-is-enumitem"></a></dt>
<dd>

Selects only enum item entities.

</dd>

<dt class="selector-term"><code id="selector-is-type">is:type</code><a class="permalink" href="#selector-is-type"></a></dt>
<dd>

Selects only data types.

</dd>

<dt class="selector-term"><code id="selector-is-primary">is:primary</code><a class="permalink" href="#selector-is-primary"></a></dt>
<dd>

Selects only class, enum, and type entities.

</dd>

<dt class="selector-term"><code id="selector-is-secondary">is:secondary</code><a class="permalink" href="#selector-is-secondary"></a></dt>
<dd>

Selects only property, function, event, callback, and enum item entities.

</dd>

<dt class="selector-term"><code id="selector-is-member">is:member</code><a class="permalink" href="#selector-is-member"></a></dt>
<dd>

Selects only property, function, event, and callback entities.

</dd>
</dl>

### Fields
<dl>
<dt class="selector-term"><code id="selector-tag">tag:foo</code><a class="permalink" href="#selector-tag"></a></dt>
<dd>

Selects entities that have tag *foo*. The tag is case-insensitive, but must
otherwise match exactly.

</dd>

<dt class="selector-term"><code id="selector-removed">removed:yes</code><a class="permalink" href="#selector-removed"></a></dt>
<dd>

Selects entities that are not present in the current revision of the API
([bool](#bool)).

</dd>

<dt class="selector-term"><code id="selector-superclasses">superclasses:N</code><a class="permalink" href="#selector-superclasses"></a></dt>
<dd>

Selects class entities where the number of superclasses matches *N*
([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-subclasses">subclasses:N</code><a class="permalink" href="#selector-subclasses"></a></dt>
<dd>

Selects class entities where the number of subclasses matches *N*
([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-members">members:N</code><a class="permalink" href="#selector-members"></a></dt>
<dd>

Selects class entities where the number of members matches *N*
([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-superclass">superclass:foo</code><a class="permalink" href="#selector-superclass"></a></dt>
<dd>

Selects class entities with a superclass whose name matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-ancestor">ancestor:N</code><a class="permalink" href="#selector-ancestor"></a></dt>
<dd>

Selects class entities that match the *N*th ([number](#number)) superclass,
starting at 0 from the parent superclass. For example, `superclass:GuiObject
ancestor:0` will only match classes where the parent superclass is "GuiObject".

</dd>

<dt class="selector-term"><code id="selector-subclass">subclass:foo</code><a class="permalink" href="#selector-subclass"></a></dt>
<dd>

Selects class entities with a subclass whose name matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-memcat">memcat:foo</code><a class="permalink" href="#selector-memcat"></a></dt>
<dd>

Selects class entities where the memory category matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-threadsafety">threadsafety:foo</code><a class="permalink" href="#selector-threadsafety"></a></dt>
<dd>

Selects member entities where the thread safety matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-security">security:foo</code><a class="permalink" href="#selector-security"></a></dt>
<dd>

Selects function, event, and callback entities where the security matches *foo*,
or property entities where the read or write security matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-cansave">cansave:yes</code><a class="permalink" href="#selector-cansave"></a></dt>
<dd>

Selects property entities that can be serialized ([bool](#bool)).

</dd>

<dt class="selector-term"><code id="selector-canload">canload:yes</code><a class="permalink" href="#selector-canload"></a></dt>
<dd>

Matches property entities that can be deserialized ([bool](#bool)).

</dd>

<dt class="selector-term"><code id="selector-readsecurity">readsecurity:foo</code><a class="permalink" href="#selector-readsecurity"></a></dt>
<dd>

Selects property entities where the read security matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-writesecurity">writesecurity:foo</code><a class="permalink" href="#selector-writesecurity"></a></dt>
<dd>

Selects property entities where the write security matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-valuetypecat">valuetypecat:foo</code><a class="permalink" href="#selector-valuetypecat"></a></dt>
<dd>

Selects property entities where the category of the value type matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-valuetypename">valuetypename:foo</code><a class="permalink" href="#selector-valuetypename"></a></dt>
<dd>

Selects property entities where the name of the value type matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-category">category:foo</code><a class="permalink" href="#selector-category"></a></dt>
<dd>

Selects property entities where the category matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-default">default:foo</code><a class="permalink" href="#selector-default"></a></dt>
<dd>

Selects property entities where the default value matches *foo*
([number](#number) or [string](#string)).

</dd>

<dt class="selector-term"><code id="selector-returns">returns:N</code><a class="permalink" href="#selector-returns"></a></dt>
<dd>

Selects function and callback entities where the number of return values matches
*N* ([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-parameters">parameters:N</code><a class="permalink" href="#selector-parameters"></a></dt>
<dd>

Selects function, event, and callback entities where the number of parameters
matches *N* ([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-returntypecat">returntypecat:foo</code><a class="permalink" href="#selector-returntypecat"></a></dt>
<dd>

Selects function and callback entities where the category of a return type
matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-returntypename">returntypename:foo</code><a class="permalink" href="#selector-returntypename"></a></dt>
<dd>

Selects function and callback entities where the name of a return type matches
*foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-returntypeopt">returntypeopt:yes</code><a class="permalink" href="#selector-returntypeopt"></a></dt>
<dd>

Selects function and callback entities where a return type is optional
([bool](#bool)).

</dd>

<dt class="selector-term"><code id="selector-paramtypecat">paramtypecat:foo</code><a class="permalink" href="#selector-paramtypecat"></a></dt>
<dd>

Selects function, event, and callback entities where the category of a parameter
type matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-paramtypename">paramtypename:foo</code><a class="permalink" href="#selector-paramtypename"></a></dt>
<dd>

Selects function, event, and callback entities where the name of a parameter
type matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-paramtypeopt">paramtypeopt:yes</code><a class="permalink" href="#selector-paramtypeopt"></a></dt>
<dd>

Selects function, event, and callback entities where a parameter is optional.
([bool](#bool)).

</dd>

<dt class="selector-term"><code id="selector-paramname">paramname:foo</code><a class="permalink" href="#selector-paramname"></a></dt>
<dd>

Selects function, event, and callback entities where the name of a parameter
matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-paramdefault">paramdefault:foo</code><a class="permalink" href="#selector-paramdefault"></a></dt>
<dd>

Selects property entities where the default value of a parameter matches *foo*
([number](#number) or [string](#string)).

</dd>

<dt class="selector-term"><code id="selector-enumitems">enumitems:N</code><a class="permalink" href="#selector-enumitems"></a></dt>
<dd>

Selects enum entities where the number of enum items matches *N*
([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-itemvalue">itemvalue:N</code><a class="permalink" href="#selector-itemvalue"></a></dt>
<dd>

Selects enum item entities where the item value matches *N* ([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-legacynames">legacynames:N</code><a class="permalink" href="#selector-legacynames"></a></dt>
<dd>

Selects enum item entities where the number of legacy names matches *N*
([number](#number)).

</dd>

<dt class="selector-term"><code id="selector-legacyname">legacyname:foo</code><a class="permalink" href="#selector-legacyname"></a></dt>
<dd>

Selects enum item entities where a legacy name matches *foo*
([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-typecat">typecat:foo</code><a class="permalink" href="#selector-typecat"></a></dt>
<dd>

Selects type entities where the category matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-primary">primary:foo</code><a class="permalink" href="#selector-primary"></a></dt>
<dd>

Selects entities where the primary name matches *foo* ([string](#string)).

</dd>

<dt class="selector-term"><code id="selector-secondary">secondary:foo</code><a class="permalink" href="#selector-secondary"></a></dt>
<dd>

Selects secondary entities where the secondary name matches *foo*
([string](#string)).

</dd>
</dl>

### List selector
List selectors cause the values of entity fields to be selected instead of the
entities themselves.

List selectors are excluded from the logic of the expression. They do not
determine whether entities match or do not match, but instead alter how the
search results are displayed.

<dl>
<dt class="selector-term"><code id="selector-list-field">foo:</code><a class="permalink" href="#selector-list-field"></a></dt>
<dd>

Lists aggregated values corresponding to field *foo* for entities matching the
rest of the query. That is, while the field selector `foo:value` will select
entities where field *foo* matches *value*, the list selector `foo:` will select
all possible values of field *foo*.

</dd>

<dt class="selector-term"><code id="selector-list">*:</code><a class="permalink" href="#selector-list"></a></dt>
<dd>

Lists all possible fields for entities matching the rest of the query. Each
result can be used as the *field* part of a field selector. That is, if `*:`
returns `foo`, then `foo:` will return all values of field *foo*, and
`foo:value` will match specific values.

</dd>
</dl>

The score of each value result is the sum of scores of the aggregated entity
results for that value.

If the remaining query is empty (that is, the entire query is just list
selectors), then all entities are selected.

### Result selectors
Result selectors are used to control search results. They have the form
`/name:value`. The entire selector is case-insensitive.

Result selectors are excluded from the logic of the expression. They do not
determine whether entities match or do not match, but instead alter how the
search results are displayed.

<dl>
<dt class="selector-term"><code id="selector-limit">/limit:N</code><a class="permalink" href="#selector-limit"></a></dt>
<dd>

Sets the maximum number of results that will be displayed to *N*, which must be
a positive integer. Defaults to 50.

</dd>

<dt class="selector-term"><s><code id="selector-sort">/sort:field</code></s><a class="permalink" href="#selector-sort"></a></dt>
<dd>

: Sorts search results according to value *field*. Values are case-insensitive.
    Defaults to `/sort:score`. The following values are valid:
  - `score`: Sort by score. Defaults to descending.
  - `name`: Sort by entity name. Defaults to ascending.
  - `random`: Shuffle the results randomly.

</dd>

<dt class="selector-term"><s><code id="selector-sort-asc">/sort:field&lt;</code></s><a class="permalink" href="#selector-sort-asc"></a></dt>
<dd>

Force *field* to sort ascending.

</dd>

<dt class="selector-term"><s><code id="selector-sort-desc">/sort:field&gt;</code></s><a class="permalink" href="#selector-sort-desc"></a></dt>
<dd>

Force *field* to sort descending.

</dd>

<dt class="selector-term"><s><code id="selector-go">/go:location</code></s><a class="permalink" href="#selector-go"></a></dt>
<dd>

If included, when the search is submitted (when the enter key is pressed) the
page will redirect to the page at *location* corresponding to the first search
result. Locations are case-insensitive. The following locations are valid:
- `here`: Redirects to the page on this website (default).
- `docs`: Redirects to the corresponding Creator Hub documentation page.
- `git`: Redirects to the corresponding file in the creator-docs Git repository.

</dd>
</dl>

## Components
These are not selectors themselves, but form components of more specific
selectors.

### String
Compares against string-like values.

<dl>
<dt class="selector-term"><code id="selector-string-fuzzy">text</code><a class="permalink" href="#selector-string-fuzzy"></a></dt>
<dt class="selector-term"><code id="selector-string-fuzzy-delimited">~text~</code><a class="permalink" href="#selector-string-fuzzy-delimited"></a></dt>
<dd>

Matches *text* against strings using a fuzzy-matching algorithm.
Case-insensitive.

</dd>

<dt class="selector-term"><code id="selector-string-sub">'text'</code><a class="permalink" href="#selector-string-sub"></a></dt>
<dd>

Matches strings that contain *text* as a sub-string. Case-sensitive.

</dd>

<dt class="selector-term"><code id="selector-string-exact">"text"</code><a class="permalink" href="#selector-string-exact"></a></dt>
<dd>

Matches strings that are exactly equal to *text*. Case-sensitive.

</dd>

<dt class="selector-term"><code id="selector-string-regexp">/text/</code><a class="permalink" href="#selector-string-regexp"></a></dt>
<dd>

Matches strings that match the regular expression */text/*. The syntax is
expected match a JavaScript RegExp literal. The only difference is that every
`/` character embedded within the regular expression must be escaped with a `\`
character. That is, while the expression `/[^/]/` may be valid in JavaScript, as
a selector, it must be escaped as `/[^\/]/`. The `i`, `m`, `s`, `u`, and `v`
flags are allowed.

</dd>
</dl>

Also includes the [anything](#selector-any) component.

The sub-string and exact-string selectors use `\` for escaping certain
characters. The following escape sequences are transformed:
- `\\`: Single escape character.
- `\'`: Sub-string delimiter.
- `\"`: Exact-string delimiter.
- `\t`: Tab character.
- `\n`: Newline character.
- `\r`: Carriage return character.
- `\␊`: A literal newline is tranformed into no character.
- `\xXX`: Escapes a byte with the hex code *XX*.
- `\uXXXX`: Escapes a unicode character code U+*XXXX*.
- `\UXXXXXXXX`: Escapes a unicode code point U+*XXXXXXXX*. Only codes under
  0x110000 are valid.

Other instances of `\` are interpreted as-is.

### Number
Compares against numeric values.

<dl>
<dt class="selector-term"><code id="selector-number-eq">N</code><a class="permalink" href="#selector-number-eq"></a></dt>
<dd>

Matches numbers that are equal to *N*.

</dd>

<dt class="selector-term"><code id="selector-number-lt">&lt;N</code><a class="permalink" href="#selector-number-lt"></a></dt>
<dd>

Matches numbers that are less than *N*.

</dd>

<dt class="selector-term"><code id="selector-number-le">&lt;=N</code><a class="permalink" href="#selector-number-le"></a></dt>
<dd>

Matches numbers that are less than or equal to *N*.

</dd>

<dt class="selector-term"><code id="selector-number-gt">&gt;N</code><a class="permalink" href="#selector-number-gt"></a></dt>
<dd>

Matches numbers that are greater than *N*.

</dd>

<dt class="selector-term"><code id="selector-number-ge">&gt;=N</code><a class="permalink" href="#selector-number-ge"></a></dt>
<dd>

Matches numbers that are greater than or equal to *N*.

</dd>

<dt class="selector-term"><code id="selector-number-range">N..M</code><a class="permalink" href="#selector-number-range"></a></dt>
<dd>

Matches numbers that are greater than or equal to *N* and less than or equal to
*M*.

</dd>
</dl>

Also includes the [anything](#selector-any) component.

### Bool
Compares against boolean values.

<dl>
<dt class="selector-term"><code id="selector-false-0">0</code><a class="permalink" href="#selector-false-0"></a></dt>
<dt class="selector-term"><code id="selector-false-no">no</code><a class="permalink" href="#selector-false-no"></a></dt>
<dt class="selector-term"><code id="selector-false">false</code><a class="permalink" href="#selector-false"></a></dt>
<dd>

Matches values that are false.

</dd>

<dt class="selector-term"><code id="selector-true-1">1</code><a class="permalink" href="#selector-true-1"></a></dt>
<dt class="selector-term"><code id="selector-true-yes">yes</code><a class="permalink" href="#selector-true-yes"></a></dt>
<dt class="selector-term"><code id="selector-true">true</code><a class="permalink" href="#selector-true"></a></dt>
<dd>

Matches values that are true.

</dd>
</dl>

Also includes the [anything](#selector-any) component.

### Anything
<dl>
<dt class="selector-term"><code id="selector-any">*</code><a class="permalink" href="#selector-any"></a></dt>
<dd>

Matches anything. Included by the [string](#string), [number](#number), and
[bool](#bool) components.

</dd>
</dl>


## Whitespace
Whitespace between selectors can contain any unicode space characters, including
newlines. Whitespace may also contain comments:

<dl>
<dt class="selector-term"><code id="selector-comment">#{comment}#</code><a class="permalink" href="#selector-comment"></a></dt>
<dd>

Indicates an arbitrary block-comment. Is considered whitespace.

</dd>
</dl>
