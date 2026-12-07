import { expect, it, jest } from '@jest/globals';
import { act } from 'react';
import { createRoot } from 'test-renderer';
import { CatalogOption } from './CatalogOption';

it('changes the visible and accessible label when an option is disabled', async () => {
  const root = createRoot();
  const onPress = jest.fn();
  const button = label => root.container.queryAll(node =>
    node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label)[0];
  const text = label => root.container.queryAll(node => node.children.includes(label));
  try {
    await act(async () => root.render(<CatalogOption label="위치 사용" onPress={onPress} />));
    expect(button('위치 사용').props.accessibilityState.disabled).toBe(false);
    expect(text('위치 사용')).toHaveLength(1);

    await act(async () => root.render(<CatalogOption label="위치 사용" onPress={onPress} disabled />));
    expect(button('위치 사용 · 사용 불가').props.accessibilityState.disabled).toBe(true);
    expect(text('위치 사용 · 사용 불가')).toHaveLength(1);
    expect(text('위치 사용')).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
  }
});
