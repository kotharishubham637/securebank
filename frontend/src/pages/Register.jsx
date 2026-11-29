import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Logo } from '../components/Layout';
import Field from '../components/Field';
import { SubmitButton } from '../components/Spinner';
import { errorMessage } from '../utils/format';

export default function Register() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e = {};
    if (form.fullName.trim().length < 2) e.fullName = 'Enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email address';
    if (form.phone && !/^\+?[0-9 ()-]{7,20}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number';
    if (form.password.length < 8) e.password = 'Use at least 8 characters';
    else if (!/[a-z]/.test(form.password) || !/[A-Z]/.test(form.password) || !/[0-9]/.test(form.password))
      e.password = 'Include an uppercase letter, a lowercase letter and a digit';
    if (form.confirm !== form.password) e.confirm = 'Passwords do not match';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      await register({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        password: form.password,
      });
      toast.success('Account created. Welcome to SecureBank!');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const cls = (k) => `input ${errors[k] ? 'input-error' : ''}`;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo light /></div>
        <form onSubmit={onSubmit} noValidate className="card space-y-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Open your account</h1>
            <p className="mt-1 text-sm text-slate-500">A checking account is created for you instantly.</p>
          </div>
          <Field id="fullName" label="Full name" error={errors.fullName}>
            <input id="fullName" autoComplete="name" className={cls('fullName')} value={form.fullName} onChange={set('fullName')} />
          </Field>
          <Field id="email" label="Email" error={errors.email}>
            <input id="email" type="email" autoComplete="email" className={cls('email')} value={form.email} onChange={set('email')} />
          </Field>
          <Field id="phone" label="Phone (optional)" error={errors.phone}>
            <input id="phone" type="tel" autoComplete="tel" className={cls('phone')} value={form.phone} onChange={set('phone')} />
          </Field>
          <Field id="password" label="Password" error={errors.password} hint="At least 8 characters with upper-case, lower-case and a digit.">
            <input id="password" type="password" autoComplete="new-password" className={cls('password')} value={form.password} onChange={set('password')} />
          </Field>
          <Field id="confirm" label="Confirm password" error={errors.confirm}>
            <input id="confirm" type="password" autoComplete="new-password" className={cls('confirm')} value={form.confirm} onChange={set('confirm')} />
          </Field>
          <SubmitButton loading={loading}>Create account</SubmitButton>
          <p className="text-center text-sm text-slate-500">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">Log in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
