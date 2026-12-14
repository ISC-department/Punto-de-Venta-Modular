import { createElement } from 'react';
import { vi } from 'vitest';
import { cleanup, configure, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../src/core/App';

// The CI machine is slower than ours, so wait longer before failing.
configure({ asyncUtilTimeout: 5000 });

export const user = userEvent.setup();

// Opens the app from the login screen, as if it had just been started.
export async function openApp() {
  cleanup();
  await window.pos.logout();
  window.alert = vi.fn();
  window.confirm = vi.fn(() => true);
  render(createElement(App));
}

// Types a PIN on the numeric keypad and confirms it.
export async function enterPin(pin) {
  for (const digit of pin) {
    await user.click(screen.getByRole('button', { name: digit }));
  }
  await user.click(document.querySelector('.tecla-primaria'));
}

export async function openAppAs(pin) {
  await openApp();
  await enterPin(pin);
  await screen.findByText('Cerrar sesión');
}

// Opens a section from the sidebar.
export async function goTo(name) {
  const sidebar = within(document.querySelector('.barra-lateral'));
  await user.click(await sidebar.findByRole('button', { name }));
}

// Finds the table row that contains a text.
export async function findRow(text) {
  return (await screen.findByText(text)).closest('tr');
}

export async function fillField(placeholder, value) {
  const field = screen.getByPlaceholderText(placeholder);
  await user.clear(field);
  if (value !== '') await user.type(field, value);
}

export function lastAlert() {
  return window.alert.mock.calls.at(-1)?.[0];
}
