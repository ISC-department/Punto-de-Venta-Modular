// @vitest-environment jsdom
import path from 'node:path';
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { getDb } from '../../../electron/db.js';
import { electronState } from '../../helpers/fakeElectron.js';
import { startBackend, stopBackend, createUserWithAccess } from '../../helpers/startBackend.js';
import { user, openAppAs, goTo, findRow, lastAlert } from '../../helpers/screens.js';

let log;

beforeAll(async () => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await startBackend();
  await window.pos.login('1234');
  await window.pos.activateModule('cash-cut');
  await createUserWithAccess('Ana', '4321', { 'cash-cut': 'view' });
});

afterAll(() => {
  stopBackend();
  log.mockRestore();
});

async function openCashCut(pin = '1234') {
  await openAppAs(pin);
  await goTo('Corte de Caja');
  await screen.findByText(/Corte de Caja y Turnos/);
}

const closeButton = () => screen.getByRole('button', { name: /Cerrar Turno/ });
const pdfButton = () => screen.getByRole('button', { name: /Guardar PDF/ });
const openHistory = () => user.click(screen.getByRole('button', { name: 'Historial de Cortes' }));

it('opens an empty shift if the sales tables do not exist yet', async () => {
  await openCashCut();
  expect(screen.getByText('No hay ventas en este turno.')).toBeTruthy();
  expect(closeButton().disabled).toBe(true);
  expect(pdfButton().disabled).toBe(true);
  await waitFor(() =>
    expect(log).toHaveBeenCalledWith('Error al cargar datos del corte de caja:', expect.any(Error)));
});

describe('with sales in the shift', () => {
  beforeAll(async () => {
    await window.pos.login('1234');
    await window.pos.activateModule('inventory');
    await window.pos.activateModule('sales');
    const { id } = await window.pos.saveInventoryProduct({ code: 'A1', name: 'Cuaderno', stock: 10, price: 25.5 });
    await window.pos.registerSale({ items: [{ id, quantity: 2 }], amountPaid: 60 });
  });

  beforeEach(async () => {
    electronState.saveDialogAnswer = {};
    electronState.lastReportHtml = '';
    await openCashCut();
  });

  it('shows the tickets, their products and the totals', async () => {
    const card = await screen.findByText('Ticket #1');
    expect(screen.getByText('Pagó con: $60.00 | Cambio: $9.00')).toBeTruthy();
    expect((await findRow('Cuaderno')).textContent).toContain('2 un.$51.00');

    await user.click(card);
    expect(await screen.findByText('2x Cuaderno')).toBeTruthy();
  });

  it('saves the PDF of the shift, unless the user cancels', async () => {
    await screen.findByText('Ticket #1');
    await user.click(pdfButton());
    await waitFor(() => expect(electronState.lastReportHtml).toContain('Turno Actual en Proceso'));
    expect(lastAlert()).toBeUndefined();

    const filePath = path.join(electronState.userData, 'turno.pdf');
    electronState.saveDialogAnswer = { filePath };
    await user.click(pdfButton());
    await waitFor(() => expect(lastAlert()).toContain(filePath));
    expect(electronState.lastReportHtml).toContain('$51.00');
  });

  it('explains the problem if the session ended', async () => {
    const card = await screen.findByText('Ticket #1');
    await window.pos.logout();

    await user.click(card);
    await waitFor(() =>
      expect(log).toHaveBeenCalledWith('Error al cargar detalles del ticket:', expect.any(Error)));

    await user.click(pdfButton());
    await waitFor(() => expect(lastAlert()).toBe('Ocurrió un error al generar el PDF.'));

    await user.click(closeButton());
    await waitFor(() => expect(lastAlert()).toBe('No se pudo realizar el corte: Debes iniciar sesión'));

    await openHistory();
    await waitFor(() =>
      expect(log).toHaveBeenCalledWith('Error al cargar historial de cortes:', expect.any(Error)));
  });

  it('a read-only user can look but not close the shift', async () => {
    await openCashCut('4321');
    expect(await screen.findByText('Ticket #1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Cerrar Turno/ })).toBeNull();
  });

  it('closes the shift only if the user confirms, and keeps it in the history', async () => {
    await screen.findByText('Ticket #1');
    window.confirm.mockReturnValueOnce(false);
    await user.click(closeButton());
    expect(await window.pos.listCashCuts()).toHaveLength(0);

    await user.click(closeButton());
    expect(await screen.findByText('No hay ventas en este turno.')).toBeTruthy();
    expect(lastAlert()).toContain('¡Corte de caja realizado con éxito!');

    await openHistory();
    const row = await findRow('#1');
    expect(row.textContent).toMatch(/1 tickets.*\$51\.00/);

    await user.click(within(row).getByRole('button', { name: /Guardar PDF/ }));
    await waitFor(() => expect(electronState.lastReportHtml).toContain('<td>Cuaderno</td>'));

    await user.click(screen.getByRole('button', { name: 'Corte Actual' }));
    expect(screen.getByText('No hay ventas en este turno.')).toBeTruthy();
  });

  it('shows old cuts even if their product summary is missing or damaged', async () => {
    const insert = getDb().prepare(
      'INSERT INTO sls_cash_cuts (total_tickets, total_income, product_summary) VALUES (1, 10, ?)');
    const damaged = insert.run('{damaged').lastInsertRowid;
    const missing = insert.run(null).lastInsertRowid;

    await openHistory();
    expect(await findRow('#' + damaged)).toBeTruthy();
    const row = await findRow('#' + missing);
    await user.click(within(row).getByRole('button', { name: /Guardar PDF/ }));
    await waitFor(() => expect(electronState.lastReportHtml).toContain('Sin productos registrados'));
  });
});
