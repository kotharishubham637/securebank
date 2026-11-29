import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAccount } from '../hooks/useAccount';
import Field from '../components/Field';
import { SubmitButton } from '../components/Spinner';
import { errorMessage, formatAccountNumber, formatDateTime } from '../utils/format';

export default function Profile() {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const { account } = useAccount();
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phone || '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (form.fullName.trim().length < 2) e.fullName = 'Enter your full name';
    if (form.phone && !/^\+?[0-9 ()-]{7,20}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number';
    setErrors(e);
    if (Object.keys(e).length) return;

    setLoading(true);
    try {
      await updateProfile({ fullName: form.fullName.trim(), phone: form.phone.trim() || undefined });
      toast.success('Profile updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <p className="text-sm text-slate-500">Manage your personal details.</p>
      </div>

      <form onSubmit={onSubmit} noValidate className="card space-y-5">
        <Field id="fullName" label="Full name" error={errors.fullName}>
          <input id="fullName" className={`input ${errors.fullName ? 'input-error' : ''}`} value={form.fullName} onChange={set('fullName')} />
        </Field>
        <Field id="email" label="Email" hint="Your email is your login and cannot be changed here.">
          <input id="email" className="input" value={user.email} disabled readOnly />
        </Field>
        <Field id="phone" label="Phone" error={errors.phone}>
          <input id="phone" type="tel" className={`input ${errors.phone ? 'input-error' : ''}`} value={form.phone} onChange={set('phone')} />
        </Field>
        <SubmitButton loading={loading}>Save changes</SubmitButton>
      </form>

      <div className="card">
        <h2 className="text-lg font-semibold">Account</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Account number</dt><dd className="font-mono font-medium">{account ? formatAccountNumber(account.accountNumber) : '…'}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Customer since</dt><dd className="font-medium">{formatDateTime(user.createdAt)}</dd></div>
        </dl>
      </div>
    </div>
  );
}
