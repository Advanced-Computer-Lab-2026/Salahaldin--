export default function Stub({ items, label }) {
  return (
    <div className="stub" role="group" aria-label={label}>
      {items.map((item) => (
        <span key={item.label} className={item.className || ''}>
          <small>{item.label}</small>
          {item.children}
        </span>
      ))}
    </div>
  );
}
