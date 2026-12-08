import { Link } from 'waku';
import { LazyCounter } from '../lazy-counter.js';

export default function About() {
  return (
    <main>
      <h1>About Waku on Parcel</h1>
      <LazyCounter />
      <Link to="/">Home</Link>
    </main>
  );
}
