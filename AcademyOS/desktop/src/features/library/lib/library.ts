export const libraryTabs = {catalogue:'Catalogue',loans:'On loan',overdue:'Overdue',history:'Returns'} as const;
export type LibraryTab = keyof typeof libraryTabs;
export const libraryActions = ['add_book','edit_book','add_copy','checkout','return'] as const;
export type LibraryAction = typeof libraryActions[number];
export type LibraryTitle = {id:string;title:string;author:string;isbn:string|null;revision:number;copies:number;onLoan:number};
export type LibraryCopy = {id:string;code:string;dueOn:string|null};
export type LibraryLoan = {
  id:string;title:string;code:string;studentName:string;admissionNumber:string;
  issuedOn:string;dueOn:string;returnedOn:string|null;overdue:boolean;
};
export type FamilyLibraryBook = Pick<LibraryTitle,'id'|'title'|'author'> & {available:boolean};
export type FamilyLibraryLoan = Pick<LibraryTitle,'id'|'title'|'author'> & {dueOn:string};
export type LibraryPage<T> = {records:T[];hasMore:boolean;today:string};
export type LibraryStudent = {id:string;name:string;admissionNo:string;grade:string};
