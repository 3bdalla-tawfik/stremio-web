# Storing images as base64 text in a database

Applies to: any app that stores user images or files, with any document or SQL database. The example uses Firebase.

## Mistake

An agent stored user photos as base64 text inside database documents instead of storing them as files, and did not tell the user about the tradeoff.

## Description

An app needed profile photos that other members of a shared room could see. The agent built this:

1. Shrink the picked image to at most 1280 px and re-encode it as JPEG.
2. Convert it to a `data:image/jpeg;base64,...` string of up to 400,000 characters.
3. Save the string in local storage and in one Firestore document per member.
4. Subscribe every member to the whole photo collection and use the strings as `<img src>`.

```ts
// Wrong: the image itself is a text field in the database.
await setDoc(photoRef, { image: 'data:image/jpeg;base64,/9j/4AAQ...', at: serverTimestamp() });
```

It was tempting because one string worked in local storage, the database and `<img>`, with no file service, upload code or extra access rules to set up. It worked in testing, so the problem was easy to miss.

The user found out only later, by asking how images were stored.

## Why it was a mistake

- **Larger data:** base64 adds about 33% to the size of the image, in storage and in every download.
- **Wrong service:** databases are built for small, structured records. File storage is usually much cheaper per GB and is built to serve files.
- **Hard size limit:** a Firestore document holds at most 1 MiB, so image quality was limited by the database instead of by what the app needed.
- **Wasteful downloads:** Firestore client listeners return whole documents. Every member downloaded every full photo, even to show a tiny avatar.
- **No normal image delivery:** without a file or URL, there is no simple way to use HTTP caching, a CDN, lazy loading or separate thumbnails.
- **Forgotten data:** photos were deleted when a member left, but no cleanup was found for members who closed the app or for expired rooms. Expired access rules hide data; they do not delete it.
- **False sense of safety:** base64 is an encoding, not encryption. Anyone who can read the field can see the image.
- **Hidden decision:** where user files live affects cost, privacy and later migration. The user should have made that choice.

What was right, and should be kept in any version: resizing on the device, re-encoding to remove metadata such as location, validating size and type, and letting only the owner write their photo.

## What's the correct thing in that case

**Store the file in file storage, and only a reference to it in the database.** Examples: Firebase Storage, S3, Cloudflare R2, Supabase Storage.

```ts
// Right: upload the bytes as a file, then save its path.
const path = `rooms/${roomId}/photos/${uid}.jpg`;
await uploadBytes(ref(storage, path), jpegBlob, { contentType: 'image/jpeg' });
await setDoc(photoRef, { path, at: serverTimestamp() });
```

Do these as part of the same work:

1. **Resize for the real use.** For example, about 256 px for an avatar, plus a larger version only if the app has an enlarged view. Load the larger one only when it is opened.
2. **Use binary all the way.** Use `canvas.toBlob()`, not `canvas.toDataURL()`, for uploads.
3. **Write access rules for the files.** Database rules do not protect file storage. Check ownership, membership, content type and maximum size there too.
4. **Treat download links as secrets.** A Firebase `getDownloadURL()` link works for anyone who has it, without checking the rules again. For private images, use authenticated downloads or short-lived signed links.
5. **Plan deletion.** Cover replacing a photo, leaving, deleting an account, expiry and the app closing unexpectedly. Use a server job or a storage lifecycle rule, not only client code.
6. **Handle partial failure.** If the upload works but the database write fails, remove the file or let the cleanup job find it.
7. **Plan the migration** if a base64 version has already shipped. Old app versions may still read and write the old format.

### When another choice is acceptable

| Case | Choice |
|---|---|
| User photos, attachments, anything that can grow | File storage plus a reference |
| Tiny images (a few KB), few users, and no file service available | Database **binary** type (`Bytes`, `BLOB`, `bytea`), after telling the user |
| Small copy kept only on the device | Base64 in local storage is fine; IndexedDB can hold the binary directly |
| Tiny static icon in HTML or CSS | An inline data URL is fine |
| An API that accepts only text or JSON | Base64 for the transfer only; decode it before storing |

### Before you write the code

- Am I putting a file in a database field? If so, stop and consider file storage.
- Am I choosing this because it is right, or because it avoids setting up a service?
- Who downloads this data, how often, and at what size?
- What deletes it if the client never comes back?
- Does the user know where their users' files will be stored?

If the shortcut still looks reasonable, tell the user first. For example:

> Photos can go in file storage (recommended, needs setup and access rules) or directly in the database (faster to build, but larger, limited in size and more costly as it grows). Which do you want?

**Rule to remember:** files go in file storage, references go in the database, and storage tradeoffs go to the user before the code is written.
