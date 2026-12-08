declare module '*.css';

declare module 'url:*.css' {
  const href: string;
  export default href;
}
