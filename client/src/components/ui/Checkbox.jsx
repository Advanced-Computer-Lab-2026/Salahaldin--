/*
 * Shared checkbox (THEME.md 7.4): <Checkbox checked={x} onChange={...}>Text</Checkbox>
 * Every other prop goes straight to the <input>.
 */
export default function Checkbox({ children, ...inputProps }) {
  return (
    <label className="chk">
      <input type="checkbox" {...inputProps} />
      {children}
    </label>
  );
}
