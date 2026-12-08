import { Link } from 'waku';
import { Counter } from '../counter.js';

export default async function Home() {
  return (
    <main>
      <h1>Waku on Parcel</h1>
      <Counter />
      <Link to="/about">About</Link>
    </main>
  );
}
