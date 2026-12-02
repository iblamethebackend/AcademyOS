import {CLERK_ENABLED} from './auth-providers';
export const clerkPreview = {
 home: '/clerk-preview',
 signIn: '/clerk-preview/sign-in',
 signUp: '/clerk-preview/sign-up',
};

export function clerkPreviewEnabled() {
 return CLERK_ENABLED
  && process.env.ACADEMYOS_CLERK_PREVIEW === 'true'
  && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_') === true
  && process.env.CLERK_SECRET_KEY?.startsWith('sk_test_') === true;
}
