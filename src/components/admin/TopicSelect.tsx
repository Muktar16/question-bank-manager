export type TopicOption = { id: string; label: string; group: string };

/** Every topic in the bank, grouped by "Level › Subject". */
export function TopicSelect({
  options,
  allowNone,
  noneLabel = "Unsorted (file it later)",
  ...rest
}: {
  options: TopicOption[];
  allowNone?: boolean;
  noneLabel?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const groups = new Map<string, TopicOption[]>();
  for (const o of options) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
  return (
    <select className="select wide" required={!allowNone} {...rest}>
      {allowNone ? <option value="">{noneLabel}</option> : <option value="">Choose a topic…</option>}
      {[...groups].map(([g, list]) => (
        <optgroup key={g} label={g}>
          {list.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
