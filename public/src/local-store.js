let database

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('car-master-booking', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('days')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    database = undefined
    throw error
  })
  return database
}

export async function readLocal(key) {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction('days').objectStore('days').get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function editLocal(key, edit) {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('days', 'readwrite')
    const store = transaction.objectStore('days')
    const request = store.get(key)
    let result
    let error
    request.onsuccess = () => {
      try {
        result = edit(request.result)
        if (result !== undefined) store.put(result, key)
      } catch (cause) {
        error = cause
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () => reject(error ?? transaction.error)
  })
}
