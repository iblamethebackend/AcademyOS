export const teacherPhotoBucket='teacher-profile-photos';
export const teacherPhotoLimit=5*1024*1024;
export const teacherPhotoExtensions:Readonly<Record<string,string>>={
 'image/jpeg':'jpg',
 'image/png':'png',
 'image/webp':'webp'
};

export function teacherPhotoPath(value:unknown,userId:string){
 if(typeof value!=='string'||!value.startsWith(userId+'/'))return '';
 const filename=value.slice(userId.length+1);
 return /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(filename)?value:'';
}
