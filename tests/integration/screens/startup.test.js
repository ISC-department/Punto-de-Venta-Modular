// @vitest-environment jsdom
import { createElement } from 'react';
import { it, expect, beforeAll, afterAll } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { componentesPorModulo } from '../../../src/core/registroModulos';
import { startBackend, stopBackend } from '../../helpers/startBackend.js';

beforeAll(startBackend);
afterAll(() => {
  stopBackend();
});

it('main.tsx shows the login inside #root', async () => {
  document.body.innerHTML = '<div id="root"></div>';
  await act(() => import('../../../src/main'));
  expect(document.querySelector('#root').textContent).toContain('Ingresa tu PIN para continuar');
});

it('every module in the catalog has a screen', async () => {
  await window.pos.login('1234');
  const catalog = await window.pos.getModuleCatalog();
  expect(catalog.length).toBeGreaterThan(0);
  for (const { id } of catalog) expect(componentesPorModulo[id]).toBeTypeOf('function');
});

it('the template for new modules can be rendered, read-only by default', () => {
  render(createElement(componentesPorModulo._template));
  expect(screen.getByText(/solo puede ver/)).toBeTruthy();
});
