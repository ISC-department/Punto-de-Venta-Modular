// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { startBackend, stopBackend, createUserWithAccess } from '../../helpers/startBackend.js';
import { user, openApp, openAppAs, enterPin, goTo, fillField, lastAlert } from '../../helpers/screens.js';

beforeAll(async () => {
  await startBackend();
  await window.pos.login('1234');
  await createUserWithAccess('Ana', '4321', { sales: 'view' });
});

afterAll(() => {
  stopBackend();
});

describe('login and logout', () => {
  beforeEach(openApp);

  it('asks for a PIN before signing in', async () => {
    await enterPin('');
    expect(screen.getByText('Ingresa tu PIN primero')).toBeTruthy();
  });

  it('shows the PIN only as dots, up to 6 digits, and lets the user erase', async () => {
    for (let i = 0; i < 7; i++) await user.click(screen.getByRole('button', { name: '5' }));
    expect(document.querySelectorAll('.punto-pin.lleno')).toHaveLength(6);

    await user.click(document.querySelector('.tecla-secundaria'));
    expect(document.querySelectorAll('.punto-pin.lleno')).toHaveLength(5);
  });

  it('rejects a wrong PIN and shows the attempts left', async () => {
    await enterPin('0000');
    expect(await screen.findByText(/PIN incorrecto. Intentos restantes: 4/)).toBeTruthy();
    expect(screen.queryByText('Cerrar sesión')).toBeNull();
  });

  it('opens the gallery for the administrator and returns to the login on logout', async () => {
    await enterPin('1234');
    expect(await screen.findByText('Módulos disponibles')).toBeTruthy();
    expect(screen.getByText('Admin · Administrador')).toBeTruthy();

    await user.click(screen.getByText('Cerrar sesión'));
    expect(await screen.findByText('Ingresa tu PIN para continuar')).toBeTruthy();
    await expect(window.pos.listUsers()).rejects.toThrow(/No autorizado/);
  });
});

describe('gallery', () => {
  const cardButton = (name) =>
    screen.getByRole('heading', { name }).closest('.tarjeta-modulo').querySelector('button');

  it('lets the administrator activate and deactivate a module', async () => {
    await openAppAs('1234');
    expect(screen.getByText('No tienes módulos disponibles todavía.')).toBeTruthy();

    await user.click(cardButton('Checador de precios'));
    expect(await screen.findByText('Refresco 600ml')).toBeTruthy();
    expect(await window.pos.getActiveModules()).toEqual(['price-checker']);

    await goTo('Módulos');
    expect(cardButton('Checador de precios').textContent).toBe('Desactivar');
    await user.click(cardButton('Checador de precios'));
    expect(await screen.findByText('No tienes módulos disponibles todavía.')).toBeTruthy();
    expect(await window.pos.getActiveModules()).toEqual([]);
  });

  it('explains which module is missing, or which one is using it', async () => {
    await openAppAs('1234');
    await user.click(cardButton('Caja y Ventas'));
    await waitFor(() => expect(lastAlert()).toBe(
      'No se pudo activar. Caja y Ventas necesita: Almacen e Inventario. Actívalo primero.'));
    expect(screen.getByText('Módulos disponibles')).toBeTruthy();

    await user.click(cardButton('Almacen e Inventario'));
    await screen.findByText(/Gestión de Catálogos/);
    await goTo('Módulos');
    await user.click(cardButton('Caja y Ventas'));
    await screen.findByText('Ticket de Venta');

    await goTo('Módulos');
    await user.click(cardButton('Almacen e Inventario'));
    await waitFor(() => expect(lastAlert()).toBe(
      'No se pudo desactivar. Lo necesita: Caja y Ventas. Desactívalo primero.'));
    expect(await window.pos.getActiveModules()).toEqual(expect.arrayContaining(['inventory', 'sales']));
  });

  it('shows other users only the modules of their role and no administration', async () => {
    await openAppAs('4321');
    expect(screen.getByText(/Solo el Administrador tiene permisos/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Caja y Ventas' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Almacen e Inventario' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Administración' })).toBeNull();
  });
});

describe('changing the PIN from the screen', () => {
  async function submitPinChange(currentPin, newPin, confirmation) {
    await fillField('PIN actual', currentPin);
    await fillField('PIN nuevo', newPin);
    await fillField('Repite el PIN nuevo', confirmation);
    await user.click(screen.getByRole('button', { name: 'Guardar PIN' }));
  }

  it('validates the data, changes the PIN and locks after too many failures', async () => {
    await openAppAs('4321');
    await goTo('Cambiar PIN');

    await submitPinChange('4321', '8642', '8643');
    expect(screen.getByText('Los PIN nuevos no coinciden')).toBeTruthy();

    await submitPinChange('1111', '8642', '8642');
    expect(await screen.findByText('El PIN actual es incorrecto')).toBeTruthy();

    await submitPinChange('4321', '8642', '8642');
    expect(await screen.findByText('PIN actualizado')).toBeTruthy();
    expect(screen.getByPlaceholderText('PIN actual').value).toBe('');

    // One failure is already counted: four more lock the change.
    for (let i = 0; i < 4; i++) await submitPinChange('1111', '9753', '9753');
    expect(await screen.findByText('Demasiados intentos. Espera 60 s.')).toBeTruthy();

    await openAppAs('8642');
    expect(screen.getByText(/^Ana ·/)).toBeTruthy();
  });
});

describe('login lock', () => {
  it('locks after 5 wrong PINs, counts down and disables the confirm button', async () => {
    await openApp();
    for (let i = 0; i < 5; i++) {
      await enterPin('0000');
      await waitFor(() => expect(document.querySelectorAll('.punto-pin.lleno')).toHaveLength(0));
    }
    expect(await screen.findByText('Demasiados intentos. Espera 60 s.')).toBeTruthy();
    expect(document.querySelector('.tecla-primaria').disabled).toBe(true);
    expect(await screen.findByText('Demasiados intentos. Espera 59 s.', {}, { timeout: 3000 })).toBeTruthy();
  });
});
