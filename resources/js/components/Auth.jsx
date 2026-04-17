import React, { useState } from 'react';

export default function Auth({ onAuthSuccess, csrfToken }) {
    const [isLogin, setIsLogin] = useState(true);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        const url = isLogin ? '/api/login' : '/api/register';
        const payload = isLogin ? { email, password } : { name, email, password };

        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': csrfToken
                },
                body: JSON.stringify(payload),
            });

            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.message || Object.values(data.errors || {}).flat().join(', ') || 'Authentication failed');
            }

            onAuthSuccess(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: 'var(--discord-bg)', color: 'var(--discord-text)' }}>
            <div style={{ background: 'var(--discord-panel)', padding: '32px', borderRadius: '8px', width: '480px', boxShadow: 'var(--shadow)' }}>
                <h2 style={{ textAlign: 'center', marginBottom: '8px' }}>{isLogin ? 'Welcome back!' : 'Create an account'}</h2>
                <p style={{ textAlign: 'center', color: 'var(--discord-muted)', marginBottom: '20px', fontSize: '14px' }}>
                    {isLogin ? 'We\'re so excited to see you again!' : 'Join the conversation'}
                </p>

                {error && <div style={{ color: 'var(--discord-danger)', marginBottom: '16px', fontSize: '13px', textAlign: 'center' }}>{error}</div>}

                <form onSubmit={handleSubmit}>
                    {!isLogin && (
                        <div style={{ marginBottom: '16px' }}>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: 'var(--discord-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>Username</label>
                            <input 
                                type="text" 
                                value={name} 
                                onChange={e => setName(e.target.value)} 
                                required 
                                style={{ width: '100%', padding: '10px', borderRadius: '4px', border: 'none', background: 'var(--discord-input)', color: '#fff' }} 
                            />
                        </div>
                    )}
                    
                    <div style={{ marginBottom: '16px' }}>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: 'var(--discord-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>Email</label>
                        <input 
                            type="email" 
                            value={email} 
                            onChange={e => setEmail(e.target.value)} 
                            required 
                            style={{ width: '100%', padding: '10px', borderRadius: '4px', border: 'none', background: 'var(--discord-input)', color: '#fff' }} 
                        />
                    </div>

                    <div style={{ marginBottom: '24px' }}>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: 'var(--discord-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>Password</label>
                        <input 
                            type="password" 
                            value={password} 
                            onChange={e => setPassword(e.target.value)} 
                            required 
                            style={{ width: '100%', padding: '10px', borderRadius: '4px', border: 'none', background: 'var(--discord-input)', color: '#fff' }} 
                        />
                    </div>

                    <button type="submit" className="base primary" disabled={loading} style={{ width: '100%', padding: '12px', fontSize: '16px', fontWeight: 'bold' }}>
                        {loading ? 'Please wait...' : (isLogin ? 'Log In' : 'Register')}
                    </button>
                </form>

                <div style={{ marginTop: '16px', fontSize: '13px' }}>
                    <span style={{ color: 'var(--discord-muted)' }}>
                        {isLogin ? 'Need an account?' : 'Already have an account?'}
                    </span>
                    <button 
                        type="button"
                        onClick={() => { setIsLogin(!isLogin); setError(''); }} 
                        style={{ background: 'none', border: 'none', color: 'var(--discord-brand)', cursor: 'pointer', marginLeft: '4px' }}
                    >
                        {isLogin ? 'Register' : 'Log In'}
                    </button>
                </div>
            </div>
        </div>
    );
}
