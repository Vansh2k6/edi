import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Button from '../components/Button';

describe('Button', () => {
  it('renders variants and disables', () => {
    render(
      <>
        <Button variant="primary">Save</Button>
        <Button variant="secondary">Cancel</Button>
        <Button variant="danger">Delete vault</Button>
        <Button disabled>Locked</Button>
      </>,
    );
    expect(screen.getByText('Save').className).toContain('primary');
    expect(screen.getByText('Cancel').className).toContain('secondary');
    expect(screen.getByText('Delete vault').className).toContain('danger');
    expect(screen.getByText('Locked')).toBeDisabled();
  });

  it('handles clicks', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByText('Go'));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
