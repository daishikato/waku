'use client';

import { useState } from 'react';

export function Counter({ increment }) {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      onClick={async () => setCount(await increment(count))}
    >
      Count: {count}
    </button>
  );
}
