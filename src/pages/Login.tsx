import { useState, type FormEvent } from 'react'
import { useLogin } from '../api/hooks'
import { Logo } from '../components/Layout'
import { Button, inputClass } from '../components/ui'

export function Login() {
  const login = useLogin()
  const [password, setPassword] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    login.mutate(password)
  }
  return (
    <main className="grid min-h-dvh place-items-center px-6 pb-24">
      <form onSubmit={submit} className="w-full max-w-72">
        <h1>
          <Logo />
        </h1>
        <label htmlFor="password" className="mt-6 mb-1.5 block text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={login.isError}
          aria-describedby={login.isError ? 'login-error' : undefined}
          className={inputClass}
        />
        {login.isError && (
          <p id="login-error" role="alert" className="mt-2 text-sm text-danger">
            {login.error.message}
          </p>
        )}
        <Button type="submit" variant="primary" className="mt-3 min-h-10 w-full" disabled={login.isPending}>
          {login.isPending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </main>
  )
}
