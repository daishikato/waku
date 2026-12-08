'use client';
import { useEffect, useState } from 'react';

export const Textarea = () => {
  const [Autosize, setAutosize] = useState<
    typeof import('react-textarea-autosize').default | undefined
  >();
  const [value, setValue] = useState('EMPTY');
  useEffect(() => {
    void import('react-textarea-autosize').then(({ default: component }) =>
      setAutosize(() => component),
    );
  }, []);
  const Component = Autosize ?? 'textarea';
  return (
    <div>
      <Component
        data-testid="textarea"
        value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
      />
    </div>
  );
};
