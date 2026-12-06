import { useEffect, useState } from 'react';

const PHONE = '(max-width: 860px)';

export function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia?.(PHONE).matches || false);
  useEffect(() => {
    const list = window.matchMedia?.(PHONE);
    if (!list) return undefined;
    const onChange = () => setPhone(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return phone;
}
