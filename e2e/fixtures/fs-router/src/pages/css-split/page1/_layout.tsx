import type { PropsWithChildren } from 'react';
// eslint-disable-next-line import/no-unresolved -- Parcel asset URL pipeline.
import stylesheet from 'url:./styles.css';

export default function Layout(props: PropsWithChildren) {
  return (
    <>
      <link rel="stylesheet" href={stylesheet} precedence="default" />
      {props.children}
    </>
  );
}
