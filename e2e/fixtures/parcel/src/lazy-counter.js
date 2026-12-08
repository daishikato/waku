'use client';

import { useState } from 'react';

export function LazyCounter() {
  const [count, setCount] = useState(0);
  return (
    <button onClick={() => setCount(count + 1)}>About count: {count}</button>
  );
}
