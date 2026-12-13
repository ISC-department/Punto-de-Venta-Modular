import React, { useState } from 'react';

// Lets the signed-in user replace their own PIN.
export default function ChangePin() {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (newPin !== confirmation) {
      setError('Los PIN nuevos no coinciden');
      return;
    }

    const result = await window.pos.changePin(currentPin, newPin);
    if (result.ok) {
      setCurrentPin('');
      setNewPin('');
      setConfirmation('');
      setSuccess('PIN actualizado');
    } else if (result.locked) {
      setError(`Demasiados intentos. Espera ${result.seconds} s.`);
    } else {
      setError(result.error);
    }
  }

  function field(label: string, value: string, onChange: (value: string) => void) {
    return (
      <input
        className="campo-busqueda"
        type="password"
        inputMode="numeric"
        maxLength={6}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))}
      />
    );
  }

  return (
    <div className="panel-modulo">
      <h1>Cambiar PIN</h1>
      <p className="texto-tenue">El PIN nuevo debe tener de 4 a 6 dígitos.</p>
      <form className="formulario-linea" onSubmit={handleSubmit}>
        {field('PIN actual', currentPin, setCurrentPin)}
        {field('PIN nuevo', newPin, setNewPin)}
        {field('Repite el PIN nuevo', confirmation, setConfirmation)}
        <button className="boton boton-primario" type="submit">
          Guardar PIN
        </button>
      </form>
      {error && <p className="texto-error">{error}</p>}
      {success && <p>{success}</p>}
    </div>
  );
}
