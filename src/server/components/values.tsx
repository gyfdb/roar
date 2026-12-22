// signatures, types and values of members

import type { Entity, Member, Parameter, TypeRef } from "../data";
import { typeEntity } from "../data";
import { Count } from "./common";
import { EntityLink } from "./entity";

const None = () => <span class="api-none" />;

export const Type = (props: { of: TypeRef; simple?: boolean }) => (
	<EntityLink to={typeEntity(props.of)} optional={props.of.Optional} simple={props.simple} />
);

// ─ Defaults ──────────────────────────────────────────────────────────────────
// the dump has these in place of values it couldn't get
const special: Record<string, string> = {
	__api_dump_class_not_creatable__: "api-default-not-creatable",
	__api_dump_failed_to_create_class__: "api-default-failed",
	__api_dump_no_string_value__: "api-default-no-string-value",
	__api_dump_skipped_class__: "api-default-skipped-class",
	__api_dump_write_only_property__: "api-default-write-only",
};
const strings = ["string", "BinaryString", "ProtectedString", "Content"];
const literals = ["bool", "int", "int64", "float", "double"];

export function Default(props: { type?: TypeRef; value: string; simple?: boolean; context?: boolean }) {
	const { type, value } = props;
	if (value in special) return <span class={special[value]} />;
	if (type && strings.includes(type.Name)) return <span class="api-string">{value}</span>;
	if (value === "") return <None />;
	if (type?.Category === "Enum") {
		const to: Entity = { type: "EnumItem", primary: type.Name, secondary: value };
		return <EntityLink to={to} simple={props.simple} context={props.context} />;
	}
	if (!type || props.context || literals.includes(type.Name)) return <span class="api-default">{value}</span>;
	return (
		<>
			<Type of={type} simple={props.simple} />({value})
		</>
	);
}

// ─ Signatures ────────────────────────────────────────────────────────────────
export function Parameters(props: { of: Parameter[] }) {
	return (
		<>
			<span class="parameters open">(</span>
			{props.of.map((param, i) => (
				<span class="parameters parameter">
					{param.Name}: <Type of={param.Type} simple />
					{param.Optional && (
						<>
							{" = "}
							<Default type={param.Type} value={param.Default} context />
						</>
					)}
					{i < props.of.length - 1 && <span class="parameters sep">, </span>}
				</span>
			))}
			<span class="parameters close">)</span>
		</>
	);
}

export function Returns(props: { of: TypeRef[] }) {
	const types = props.of.map((type, i) => (
		<>
			<span class="returns return">
				<Type of={type} simple />
			</span>
			{i < props.of.length - 1 && <span class="returns sep">, </span>}
		</>
	));
	if (types.length === 1) return types;
	return (
		<>
			<span class="returns open">(</span>
			{types}
			<span class="returns close">)</span>
		</>
	);
}

/** What comes after the name of a member. */
export function Signature(props: { of: Member }) {
	const m = props.of;
	return (
		<>
			{m.Parameters && <Parameters of={m.Parameters} />}
			{m.ReturnType && (
				<>
					<span class="bind">: </span>
					<Returns of={m.ReturnType} />
				</>
			)}
			{m.ValueType && (
				<>
					<span class="bind">: </span>
					<span class="type">
						<Type of={m.ValueType} simple />
					</span>
				</>
			)}
		</>
	);
}

// ─ Table ─────────────────────────────────────────────────────────────────────
/** Same as a signature, but with more room. */
export function SignatureTable(props: { of: Member }) {
	const { Parameters: params, ReturnType: returns, ValueType: type } = props.of;
	const defaults = params?.some((param) => param.Optional);
	return (
		<table class="index-card params">
			{params && (
				<>
					<thead>
						<tr>
							<th class="col-name" colspan="2">
								Parameters (<Count n={params.length} />)
							</th>
							{defaults && <th class="col-default">Default</th>}
						</tr>
					</thead>
					<tbody>
						{params.map((param) => (
							<tr>
								<td class="col-name">{param.Name}</td>
								<td class="col-type">
									<Type of={param.Type} simple />
								</td>
								{defaults && (
									<td class="col-default">
										{param.Optional ? <Default type={param.Type} value={param.Default} context /> : <None />}
									</td>
								)}
							</tr>
						))}
						{params.length === 0 && (
							<tr>
								<td colspan="3">No parameters.</td>
							</tr>
						)}
					</tbody>
				</>
			)}
			{returns && returns.length > 0 && (
				<>
					<thead>
						<tr>
							<th class="col-return" colspan="3">
								Returns (<Count n={returns.length} />)
							</th>
						</tr>
					</thead>
					<tbody>
						{returns.map((type) => (
							<tr>
								<td class="col-return" colspan="3">
									<Type of={type} />
								</td>
							</tr>
						))}
					</tbody>
				</>
			)}
			{type && (
				<>
					<thead>
						<tr>
							<th class="col-valuetype" colspan="2">
								Type
							</th>
							<th class="col-default">Default</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td class="col-valuetype" colspan="2">
								<Type of={type} />
							</td>
							<td class="col-default">
								<Default type={type} value={props.of.Default ?? ""} context />
							</td>
						</tr>
					</tbody>
				</>
			)}
		</table>
	);
}
