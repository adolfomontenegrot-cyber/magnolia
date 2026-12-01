import { NextResponse, type NextRequest } from "next/server";

// Cuando llegue el dominio propio de la Dra. Berenguela, su portada muestra su web
// y todo lo demás (reservas, pagos) sigue funcionando en el mismo sitio.
const MAKA_HOSTS = ["doctoraberenguela.cl", "www.doctoraberenguela.cl"];

export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") || "").split(":")[0].toLowerCase();
  if (MAKA_HOSTS.includes(host) && req.nextUrl.pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/dra-berenguela";
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = { matcher: "/" };
