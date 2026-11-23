export function staffDestination(role:string){if(role==='Director')return '/director';return role==='Teacher'?'/teacher':'/staff'}

export type SignupRole = 'school' | 'employee';

export function signupRole(value: unknown): SignupRole | undefined {
 return value === 'school' || value === 'employee' ? value : undefined;
}
