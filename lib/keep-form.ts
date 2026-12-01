"use client";
import { startTransition } from "react";

/**
 * Envía un formulario del panel sin borrar lo escrito.
 * Con <form action={...}> React vacía el formulario al enviarlo, así que si había un error se perdía todo.
 * Al guardar bien, los formularios que deben quedar en blanco cambian de "key" y se limpian solos.
 */
export const keepOnError = (action: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
  startTransition(() => action(fd));
};
