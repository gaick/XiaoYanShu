"""One short-lived process per operation. No secrets in argv, environment or logs.

Use the desktop's libsecret directly. A locked keyring can prompt or block, so
the desktop server bounds this helper's lifetime instead of blocking startup.
"""
import ctypes as c
import sys


def run(action):
    lib = c.CDLL('libsecret-1.so.0')
    ptr, string, integer = c.c_void_p, c.c_char_p, c.c_int

    def bind(name, result, *args):
        fn = getattr(lib, name)
        fn.argtypes, fn.restype = args, result
        return fn

    # x86-64 C ABI. The trailing arguments of the variadic calls are
    # (attribute name, attribute type/value) pairs terminated by NULL.
    schema_new = bind('secret_schema_new', ptr, string, integer)
    schema_unref = bind('secret_schema_unref', None, ptr)
    schema = schema_new(b'io.github.gaick.XiaoYanShu.Model', 0, b'slot', integer(0), None)
    if not schema:
        return 1
    attrs = (b'slot', b'current', None)
    error = ptr()
    err = c.byref(error)
    error_pointer = c.POINTER(ptr)
    lookup = bind('secret_password_lookup_sync', ptr, ptr, ptr, error_pointer)
    release = bind('secret_password_free', None, ptr)
    store = bind('secret_password_store_sync', integer, ptr, string, string, string, ptr, error_pointer)
    clear = bind('secret_password_clear_sync', integer, ptr, ptr, error_pointer)
    search = bind('secret_password_search_sync', ptr, ptr, integer, ptr, error_pointer)

    def read():
        password = lookup(schema, None, err, *attrs)
        if not password:
            return None
        try:
            return c.string_at(password)
        finally:
            release(password)

    try:
        if action == 'lookup':
            value = read()
            if not error and value:
                sys.stdout.buffer.write(value)
                return 0
        elif action == 'store':
            value = sys.stdin.buffer.read(16385)
            if not value or len(value) > 16384 or b'\0' in value:
                return 1
            label = '小研书 · 模型连接'.encode()
            if store(schema, None, label, value, None, err, *attrs) and not error:
                return 0 if read() == value and not error else 1
        elif action == 'clear':
            # Clear only deletes unlocked items. A search without UNLOCK
            # also sees any locked matches, so never report a partial clear.
            clear(schema, None, err, *attrs)
            if not error:
                remaining = search(schema, 0, None, err, *attrs)
                if not error and not remaining:
                    return 0
        return 1
    finally:
        schema_unref(schema)


if __name__ == '__main__':
    try:
        code = run(sys.argv[1])
    except Exception:
        code = 1
    raise SystemExit(code)
