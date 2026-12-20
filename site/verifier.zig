//! Browser adapter. The host writes a message or an envelope followed by its
//! public key. Nothing persists beyond this instance. No WASI, heap or imports.
const std = @import("std");
const sigil = @import("sigil");
const pb = @import("printable_binary");

var input: [16384]u8 = undefined;
var scratch: [128 * 1024]u8 = undefined;

export fn buffer() [*]u8 {
    return &input;
}

export fn capacity() usize {
    return input.len;
}

// @big_o {"function":"verifier.encode","id":"demo_encode","n":"message bytes","work":"encoded bytes","model":"O(n)"}
export fn encode(len: usize) i32 {
    if (len > input.len) return -1;
    var arena = std.heap.FixedBufferAllocator.init(&scratch);
    const data = pb.encode(arena.allocator(), input[0..len], .{}) catch return -1;
    if (data.len > input.len) return -1;
    @memcpy(input[0..data.len], data);
    return @intCast(data.len);
}

// @big_o {"function":"verifier.verify","id":"demo_verify","n":"envelope and public key bytes","work":"bytes decoded","model":"O(n)"}
export fn verify(len: usize, key_len: usize) i32 {
    if (len > input.len or key_len > input.len - len) return 0;
    var arena = std.heap.FixedBufferAllocator.init(&scratch);
    const alloc = arena.allocator();
    const key = sigil.publicKeyFromText(alloc, input[len..][0..key_len]) catch return 0;
    _ = sigil.verifyEnvelope(alloc, input[0..len], &key) catch return 0;
    return 1;
}
