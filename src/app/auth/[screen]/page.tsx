
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthForm } from "@/features/auth/form";

const linkStyle = "font-medium text-indigo-800 underline decoration-indigo-300 underline-offset-4 hover:text-indigo-950";
const email = { name: "email", label: "Email address", type: "email", autoComplete: "email", maxLength: 254 } as const;
const name = { name: "name", label: "Full name", autoComplete: "name", maxLength: 200 } as const;
const code = { name: "code", label: "Six-digit email code", autoComplete: "one-time-code", inputMode: "numeric", maxLength: 6 } as const;
const newPassword = { name: "password", label: "New password (12 characters minimum)", type: "password", autoComplete: "new-password", minLength: 12, maxLength: 72 } as const;
const confirmation = { ...newPassword, name: "confirmPassword", label: "Confirm new password" };

export default async function AuthenticationPage({
  params, searchParams,
}: {
  params: Promise<{ screen: string }>;
  searchParams: Promise<{ done?: string; sent?: string }>;
}) {
  const { screen } = await params;
  const { done, sent } = await searchParams;
  switch (screen) {
    case "login":
      return (
        <>
          <Heading title="Sign in" description="Use the email address associated with your IntelliLearn AI account." />
          {done === "setup" && <Notice text="Your email is verified and your password is set. Sign in to check your account status." />}
          {done === "reset" && <Notice text="Your password was reset. Sign in with your new password." />}
          <AuthForm operation="login" fields={[email, { name: "password", label: "Password", type: "password", autoComplete: "current-password", maxLength: 72 }]} submit="Sign in" />
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-sm">
            <Link className={linkStyle} href="/auth/forgot-password">Forgot password?</Link>
            <Link className={linkStyle} href="/auth/register">Create an account</Link>
          </div>
          <Link className={linkStyle + " text-sm"} href="/auth/verify">Verify email and set password</Link>
        </>
      );
    case "register":
      return (
        <>
          <Heading title="Create an account" description="Choose the type of account you are applying for." />
          <div className="grid gap-3">
            <Link href="/auth/register-student" className="rounded-xl border border-slate-200 p-4 font-semibold text-indigo-950 hover:border-indigo-500">Student</Link>
            <Link href="/auth/register-recruiter" className="rounded-xl border border-slate-200 p-4 font-semibold text-indigo-950 hover:border-indigo-500">Recruiter</Link>
          </div>
          <p className="text-sm text-slate-600">Teachers and Placement Officers receive setup instructions from an Administrator.</p>
        </>
      );
    case "register-student":
    case "register-recruiter": {
      const recruiter = screen === "register-recruiter";
      const fields = recruiter ? [name, { ...email, label: "Work email address" }, {
        name: "organization", label: "Organization name", autoComplete: "organization", maxLength: 200,
      }] : [name, email];
      return (
        <>
          <Heading title={recruiter ? "Recruiter registration" : "Student registration"}
            description={recruiter
              ? "An Administrator will verify your affiliation after you verify your email."
              : "An Administrator will check your enrollment after you verify your email."} />
          <AuthForm operation="signup" fields={fields} values={{ role: recruiter ? "recruiter" : "student" }} submit="Request verification code" />
          <Link className={linkStyle + " text-sm"} href="/auth/register">Back to account selection</Link>
        </>
      );
    }
    case "verify":
      return (
        <>
          <Heading title="Verify your email" description="Enter the code from your email and choose a password." />
          {sent === "1" && <Notice text="If the registration request can be completed, a code will arrive by email." />}
          <AuthForm operation="verify" fields={[email, code, newPassword, confirmation]} submit="Verify and set password" />
          <details className="space-y-3 border-t border-slate-200 pt-4">
            <summary className="cursor-pointer text-sm font-medium text-indigo-800">Resend verification code</summary>
            <AuthForm operation="resend" fields={[email]} submit="Resend code" compact />
          </details>
        </>
      );
    case "forgot-password":
      return (
        <>
          <Heading title="Forgot your password?" description="Enter your account email to request a password reset code." />
          <AuthForm operation="recover" fields={[email]} submit="Request reset code" />
          <Link className={linkStyle + " text-sm"} href="/auth/reset-password">I already have a reset code</Link>
        </>
      );
    case "reset-password":
      return (
        <>
          <Heading title="Reset password" description="Enter the recovery code and choose a new password." />
          {sent === "1" && <Notice text="If the address belongs to an account, a recovery code will arrive by email." />}
          <AuthForm operation="reset" fields={[email, code, newPassword, confirmation]} submit="Reset password" />
          <Link className={linkStyle + " text-sm"} href="/auth/forgot-password">Request another code</Link>
        </>
      );
    default:
      notFound();
  }
}

function Heading({ title, description }: { title: string; description: string }) {
  return (
    <div className="space-y-2">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">{title}</h1>
      <p className="text-sm leading-6 text-slate-600">{description}</p>
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{text}</p>;
}
