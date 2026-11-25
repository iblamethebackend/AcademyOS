export function staffDestination(role:string){if(role==='Director')return '/director';return role==='Teacher'?'/teacher':'/staff'}

export type SignupRole = 'school' | 'employee' | 'family';

export function signupRole(value: unknown): SignupRole | undefined {
 return value === 'school' || value === 'employee' || value === 'family' ? value : undefined;
}
