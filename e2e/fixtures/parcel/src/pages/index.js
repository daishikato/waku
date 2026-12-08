import { randomUUID } from 'node:crypto';
import { Link } from 'waku';
import { increment } from '../actions.js';
import { Counter } from '../counter.js';

export default async function Home() {
  return (
    <main data-render-id={randomUUID()}>
      <h1>Waku on Parcel</h1>
      <Counter increment={increment.bind(null, 1)} />
      <Link to="/about">About</Link>
    </main>
  );
}
