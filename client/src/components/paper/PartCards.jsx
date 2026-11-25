const KIND = { Lecture: 'lec', Tutorial: 'tut', Lab: 'lab' };

export default function PartCards({ parts, className }) {
  return (
    <div className={className ? `pcards ${className}` : 'pcards'}>
      {parts.map((part) => (
        <div key={`${part.type}-${part.group}`} className={['pcard', KIND[part.type], part.tone].filter(Boolean).join(' ')}>
          <div className="pc-t">
            <span>{part.type}</span>
            {part.tag && <span className="pc-tag">{part.tag}</span>}
          </div>
          <div className="pc-b">
            <b>{part.group}</b>
            <span>{part.when}</span>
            <span className="mut">{part.room}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
