"""Pure, bounded text transforms. No native plugins, WASI or host imports."""

import base64
import threading
from contextlib import contextmanager

import wasmtime as wasm
from fastapi import HTTPException

gate = threading.BoundedSemaphore(2)


@contextmanager
def compile_module(encoded: str):
    if not gate.acquire(blocking=False):
        raise HTTPException(429, "Plugin runner is busy.")
    try:
        try:
            raw = base64.b64decode(encoded, validate=True)
            if not raw.startswith(b"\0asm\x01\0\0\0") or len(raw) > 49152:
                raise ValueError()
            config = wasm.Config()
            config.consume_fuel = True
            config.wasm_threads = False
            config.wasm_multi_memory = False
            config.wasm_memory64 = False
            config.max_wasm_stack = 128 * 1024
            config.parallel_compilation = False
            with wasm.Engine(config) as engine, wasm.Module(engine, raw) as module:
                exports = {e.name: e.type for e in module.exports}
                memory = exports.get("memory")
                transform = exports.get("transform")
                if (
                    module.imports
                    or not isinstance(memory, wasm.MemoryType)
                    or not isinstance(transform, wasm.FuncType)
                ):
                    raise ValueError()
                if (
                    memory.limits.min != 1
                    or memory.limits.max != 1
                    or transform.params != [wasm.ValType.i32()]
                    or transform.results != [wasm.ValType.i32()]
                ):
                    raise ValueError()
                yield engine, module
        except (
            wasm.WasmtimeError,
            wasm.Trap,
            ValueError,
            TypeError,
            IndexError,
            OverflowError,
        ) as exc:
            raise HTTPException(
                422,
                "Unsupported module, invalid text output or execution limit exceeded.",
            ) from exc
    finally:
        gate.release()


def execute(encoded: str, text: str) -> str:
    data = text.encode("utf-8")
    if len(data) > 8192:
        raise HTTPException(422, "Use up to 8192 UTF-8 bytes.")
    with compile_module(encoded) as (engine, module), wasm.Store(engine) as store:
        store.set_limits(
            memory_size=65536, table_elements=256, instances=1, tables=1, memories=1
        )
        store.set_fuel(2_000_000)
        exports = wasm.Instance(store, module, []).exports(store)
        memory = exports["memory"]
        if data:
            memory.write(store, data, 0)
        size = exports["transform"](store, len(data))
        if not 0 <= size <= 8192:
            raise ValueError()
        return memory.read(store, 0, size).decode("utf-8")
