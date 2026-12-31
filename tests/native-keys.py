"""Send keys only to the isolated Chrome window chosen by the test harness."""
import ctypes
import ctypes.util
import sys
import time

x11 = ctypes.CDLL(ctypes.util.find_library('X11'))
xtest = ctypes.CDLL(ctypes.util.find_library('Xtst'))
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XKeysymToKeycode.restype = ctypes.c_uint
x11.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
x11.XRaiseWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
xtest.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]

display = x11.XOpenDisplay(None)
if not display:
    raise SystemExit('An X11 display is required for this optional native input test.')
try:
    window = int(sys.argv[1], 16)
    x11.XRaiseWindow(display, window)
    x11.XSetInputFocus(display, window, 2, 0)
    x11.XFlush(display)
    keys = [x11.XKeysymToKeycode(display, x11.XStringToKeysym(key.encode())) for key in sys.argv[2:]]
    if not all(keys):
        raise SystemExit('Unknown native key name.')
    for pressed, ordered in [(1, keys), (0, reversed(keys))]:
        for key in ordered:
            xtest.XTestFakeKeyEvent(display, key, pressed, 0)
            x11.XFlush(display)
            time.sleep(.025)
finally:
    x11.XCloseDisplay(display)
