// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PackingItem } from '../types';
import { Packing } from './Packing';

function Harness({ initial }: { initial: PackingItem[] }) {
  const [items, setItems] = useState(initial);
  return <Packing items={items} forecast={[]} onChange={setItems} />;
}

describe('Packing', () => {
  afterEach(cleanup);

  it('shows an empty state when the list has no items', () => {
    render(<Harness initial={[]} />);
    expect(screen.getByText(/Nothing on the list yet/)).toBeTruthy();
  });

  it('does not keep saying "All packed" after every item is removed', () => {
    render(<Harness initial={[{ id: 'a', label: 'Socks', packed: false }]} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Socks' }));
    expect(screen.queryByText(/All packed/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Socks' }));
    expect(screen.queryByText(/All packed/)).toBeNull();
    expect(screen.getByText(/Nothing on the list yet/)).toBeTruthy();
  });
});
