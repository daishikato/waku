'use client';

import { useState } from 'react';
import { increment } from './actions.js';

export function Counter() {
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
