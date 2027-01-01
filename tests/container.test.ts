import { describe, expect, it } from "vite-plus/test";

import {
  CONTAINER_LAYOUT,
  CONTAINER_PORT,
  containerName,
  containerSpec,
  dockerRunArgs,
  runCommand,
} from "../src/container.ts";

const PATHS = {
  home: "/state/abc/home",
  dshHome: "/state/abc/dsh-home",
  documents: "/state/abc/documents",
  tmp: "/state/abc/tmp",
  runtime: "/state/abc/xdg-runtime",
};

describe("containerSpec", () => {
  it("names the container after the worker slug", () => {
    expect(containerName("baseline--s1")).toBe("dsh-playground-baseline--s1");
  });

  it("mounts the fixed worker directories, all writable", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
    });

    expect(spec.mounts).toEqual([
      { source: PATHS.documents, target: CONTAINER_LAYOUT.documents, readonly: false },
      { source: PATHS.dshHome, target: CONTAINER_LAYOUT.dshHome, readonly: false },
      { source: PATHS.home, target: CONTAINER_LAYOUT.home, readonly: false },
      { source: PATHS.tmp, target: CONTAINER_LAYOUT.tmp, readonly: false },
      { source: PATHS.runtime, target: CONTAINER_LAYOUT.runtime, readonly: false },
    ]);
  });

  it("never mounts the repository or the host home", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
    });

    const sources = spec.mounts.map((mount) => mount.source);
    expect(sources).not.toContain("/home/runner/repo");
    expect(sources.every((source) => source.startsWith("/state/abc/"))).toBe(true);
    expect(sources.some((source) => source.includes("node_modules"))).toBe(false);
  });

  it("maps the container layout onto the fixed /dsh paths", () => {
    expect(CONTAINER_LAYOUT.home).toBe("/dsh/home");
    expect(CONTAINER_LAYOUT.dshHome).toBe("/dsh/dsh-home");
    expect(CONTAINER_LAYOUT.documents).toBe("/dsh/documents");
    expect(CONTAINER_LAYOUT.workspace).toBe("/dsh/documents/deepseek-harness/default-workspace");
    expect(CONTAINER_LAYOUT.workspace).toBe(
      `${CONTAINER_LAYOUT.documents}/deepseek-harness/default-workspace`,
    );
    expect(CONTAINER_LAYOUT.tmp).toBe("/dsh/tmp");
    expect(CONTAINER_LAYOUT.runtime).toBe("/dsh/runtime");
    expect(CONTAINER_PORT).toBe(8080);
  });

  it("sets the DSH environment for bridge mode", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
    });

    expect(spec.env).toEqual({
      DSH_HOME: "/dsh/dsh-home",
      HOME: "/dsh/home",
      XDG_RUNTIME_DIR: "/dsh/runtime",
      TMPDIR: "/dsh/tmp",
      DSH_PORT: "8080",
    });
    expect(spec.env.DSH_HOST).toBeUndefined();
    expect(spec.publishHost).toBe("127.0.0.1");
    expect(spec.webArgs).toEqual([]);
  });

  it("binds the host port inside the container in host network mode", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "host",
      hostPort: 45123,
    });

    expect(spec.containerPort).toBe(45123);
    expect(spec.env.DSH_PORT).toBe("45123");
    expect(spec.env.DSH_HOST).toBe("127.0.0.1");
  });

  it("binds the requested host address in host network mode", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "host",
      hostPort: 45123,
      bindHost: "192.168.9.100",
    });

    expect(spec.env.DSH_HOST).toBe("192.168.9.100");
  });

  it("never sets DSH_HOST in bridge mode, even for a non-loopback publish host", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
      publishHost: "192.168.9.100",
      bindHost: "192.168.9.100",
      webArgs: ["--public-url", "http://192.168.9.100:45123/", "--trusted-host", "192.168.9.100"],
    });

    expect(spec.env.DSH_HOST).toBeUndefined();
    expect(spec.publishHost).toBe("192.168.9.100");
    expect(spec.webArgs).toEqual([
      "--public-url",
      "http://192.168.9.100:45123/",
      "--trusted-host",
      "192.168.9.100",
    ]);
  });

  it("appends extra mounts after the fixed mounts", () => {
    const extra = { source: "/state/native", target: "/dsh/native", readonly: true };
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
      extraMounts: [extra],
    });

    expect(spec.mounts).toHaveLength(6);
    expect(spec.mounts.at(-1)).toEqual(extra);
  });

  it("merges extra env without letting it override core variables", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
      extraEnv: {
        DEEPSEEK_API_KEY: "secret",
        DSH_HOME: "/evil",
        HOME: "/evil",
        DSH_PORT: "1",
        DSH_HOST: "0.0.0.0",
      },
    });

    expect(spec.env.DEEPSEEK_API_KEY).toBe("secret");
    expect(spec.env.DSH_HOME).toBe("/dsh/dsh-home");
    expect(spec.env.HOME).toBe("/dsh/home");
    expect(spec.env.DSH_PORT).toBe("8080");
    expect(spec.env.DSH_HOST).toBeUndefined();
  });
});

describe("dockerRunArgs", () => {
  const bridge = containerSpec({
    slug: "abc123",
    image: "dsh-web-profile-playground:1",
    paths: PATHS,
    networkMode: "bridge",
    hostPort: 45123,
  });

  it("starts with run and the hardening flags", () => {
    const args = dockerRunArgs(bridge);

    expect(args[0]).toBe("run");
    expect(args).toContain("--detach");
    expect(args).toContain("--read-only");
    expect(args).toContain("--init");
    expect(args).toContain("--cap-drop");
    expect(args[args.indexOf("--cap-drop") + 1]).toBe("ALL");
    expect(args).toContain("--security-opt");
    expect(args[args.indexOf("--security-opt") + 1]).toBe("no-new-privileges");
    expect(args[args.indexOf("--tmpfs") + 1]).toBe("/tmp:rw,size=512m");
    expect(args[args.indexOf("--workdir") + 1]).toBe(CONTAINER_LAYOUT.workspace);
    expect(args[args.indexOf("--name") + 1]).toBe("dsh-playground-abc123");
  });

  it("ends with the image", () => {
    expect(dockerRunArgs(bridge).at(-1)).toBe("dsh-web-profile-playground:1");
  });

  it("publishes the port on the loopback interface in bridge mode", () => {
    const args = dockerRunArgs(bridge);

    expect(args).toContain("--publish");
    expect(args[args.indexOf("--publish") + 1]).toBe("127.0.0.1:45123:8080");
    expect(args).toContain("--add-host");
    expect(args[args.indexOf("--add-host") + 1]).toBe("host.docker.internal:host-gateway");
    expect(args).not.toContain("--network");
  });

  it("publishes to a non-loopback publicHost and appends web args after the image", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
      publishHost: "192.168.9.100",
      webArgs: ["--public-url", "http://192.168.9.100:45123/", "--trusted-host", "192.168.9.100"],
    });
    const args = dockerRunArgs(spec);

    expect(args[args.indexOf("--publish") + 1]).toBe("192.168.9.100:45123:8080");
    expect(args.at(-5)).toBe("dsh-web-profile-playground:1");
    expect(args.slice(-4)).toEqual([
      "--public-url",
      "http://192.168.9.100:45123/",
      "--trusted-host",
      "192.168.9.100",
    ]);
  });

  it("uses the host network and no publish in host mode", () => {
    const host = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "host",
      hostPort: 45123,
    });
    const args = dockerRunArgs(host);

    expect(args[args.indexOf("--network") + 1]).toBe("host");
    expect(args).not.toContain("--publish");
    expect(args).not.toContain("--add-host");
  });

  it("passes every mount as a volume flag with its access mode", () => {
    const args = dockerRunArgs(bridge);
    const volumes = args.filter((arg, index) => args[index - 1] === "-v");

    expect(volumes).toEqual([
      `${PATHS.documents}:${CONTAINER_LAYOUT.documents}:rw`,
      `${PATHS.dshHome}:${CONTAINER_LAYOUT.dshHome}:rw`,
      `${PATHS.home}:${CONTAINER_LAYOUT.home}:rw`,
      `${PATHS.tmp}:${CONTAINER_LAYOUT.tmp}:rw`,
      `${PATHS.runtime}:${CONTAINER_LAYOUT.runtime}:rw`,
    ]);
  });

  it("passes extra mounts and the resolved extra env as flags", () => {
    const spec = containerSpec({
      slug: "abc123",
      image: "dsh-web-profile-playground:1",
      paths: PATHS,
      networkMode: "bridge",
      hostPort: 45123,
      extraMounts: [{ source: "/state/native", target: "/dsh/native", readonly: true }],
      extraEnv: { DEEPSEEK_API_KEY: "secret" },
    });
    const args = dockerRunArgs(spec);
    const volumes = args.filter((arg, index) => args[index - 1] === "-v");
    const envs = args.filter((arg, index) => args[index - 1] === "--env");

    expect(volumes).toContain("/state/native:/dsh/native:ro");
    expect(envs).toContain("DEEPSEEK_API_KEY=secret");
    expect(envs).toContain("DSH_HOME=/dsh/dsh-home");
  });

  it("passes every environment entry as an env flag", () => {
    const args = dockerRunArgs(bridge);
    const envs = args.filter((arg, index) => args[index - 1] === "--env");

    expect(envs).toEqual([
      "DSH_HOME=/dsh/dsh-home",
      "HOME=/dsh/home",
      "XDG_RUNTIME_DIR=/dsh/runtime",
      "TMPDIR=/dsh/tmp",
      "DSH_PORT=8080",
    ]);
  });

  it("keeps the exact argument order", () => {
    const args = dockerRunArgs(bridge);

    expect(args).toEqual([
      "run",
      "--detach",
      "--name",
      "dsh-playground-abc123",
      "--read-only",
      "--init",
      "--tmpfs",
      "/tmp:rw,size=512m",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--workdir",
      "/dsh/documents/deepseek-harness/default-workspace",
      ...(process.platform === "linux"
        ? ["--user", `${process.getuid?.()}:${process.getgid?.()}`]
        : []),
      "-v",
      `${PATHS.documents}:${CONTAINER_LAYOUT.documents}:rw`,
      "-v",
      `${PATHS.dshHome}:${CONTAINER_LAYOUT.dshHome}:rw`,
      "-v",
      `${PATHS.home}:${CONTAINER_LAYOUT.home}:rw`,
      "-v",
      `${PATHS.tmp}:${CONTAINER_LAYOUT.tmp}:rw`,
      "-v",
      `${PATHS.runtime}:${CONTAINER_LAYOUT.runtime}:rw`,
      "--publish",
      "127.0.0.1:45123:8080",
      "--add-host",
      "host.docker.internal:host-gateway",
      "--env",
      "DSH_HOME=/dsh/dsh-home",
      "--env",
      "HOME=/dsh/home",
      "--env",
      "XDG_RUNTIME_DIR=/dsh/runtime",
      "--env",
      "TMPDIR=/dsh/tmp",
      "--env",
      "DSH_PORT=8080",
      "dsh-web-profile-playground:1",
    ]);
  });
});

describe("runCommand", () => {
  it("reports the exit status, stdout and stderr of the command", async () => {
    const result = await runCommand([
      process.execPath,
      "-e",
      'process.stdout.write("out"); process.stderr.write("err"); process.exit(3);',
    ]);

    expect(result).toEqual({
      ok: false,
      status: 3,
      stdout: "out",
      stderr: "err",
      timedOut: false,
    });
  });

  it("streams stdout and stderr chunks while the command is still running", async () => {
    const chunks: string[] = [];
    const arrivals: number[] = [];
    const result = await runCommand(
      [
        process.execPath,
        "-e",
        'process.stdout.write("first\\n"); process.stderr.write("second\\n"); setTimeout(() => process.stdout.write("third\\n"), 1500);',
      ],
      10_000,
      {
        onOutput: (chunk) => {
          chunks.push(chunk);
          arrivals.push(Date.now());
        },
      },
    );

    expect(result.ok).toBe(true);
    expect(result.stdout).toContain("first");
    expect(result.stdout).toContain("third");
    expect(result.stderr).toContain("second");
    const streamed = chunks.join("");
    expect(streamed).toContain("first");
    expect(streamed).toContain("second");
    expect(streamed).toContain("third");
    // Chunks arrive as the child writes them instead of being batched when it exits.
    expect((arrivals.at(-1) ?? 0) - (arrivals[0] ?? 0)).toBeGreaterThan(1000);
  });

  it("reports a missing binary as a failure instead of throwing", async () => {
    const result = await runCommand(["dsh-playground-command-that-does-not-exist"]);

    expect(result.ok).toBe(false);
    expect(result.status).not.toBe(0);
    expect(result.stderr.length).toBeGreaterThan(0);
  });

  it("captures output larger than the default 1 MiB child_process buffer", async () => {
    const result = await runCommand([
      process.execPath,
      "-e",
      'process.stdout.write("x".repeat(2 * 1024 * 1024))',
    ]);

    expect(result.ok).toBe(true);
    expect(result.status).toBe(0);
    expect(result.stdout).toHaveLength(2 * 1024 * 1024);
  });

  it("kills a command on timeout and never reports success even if it traps SIGTERM", async () => {
    const start = Date.now();
    const result = await runCommand(
      [
        process.execPath,
        "-e",
        'process.on("SIGTERM", () => process.exit(0)); setTimeout(() => {}, 10000);',
      ],
      200,
    );

    expect(result.ok).toBe(false);
    expect(result.status).not.toBe(0);
    expect(result.timedOut).toBe(true);
    expect(result.stderr).toMatch(/timed out/i);
    expect(Date.now() - start).toBeLessThan(3000);
  });

  it("kills a command that ignores SIGTERM on timeout", async () => {
    const start = Date.now();
    const result = await runCommand(
      [
        process.execPath,
        "-e",
        'process.on("SIGTERM", () => {}); setTimeout(() => process.exit(0), 10000);',
      ],
      200,
    );

    expect(result.ok).toBe(false);
    expect(result.status).not.toBe(0);
    expect(result.timedOut).toBe(true);
    expect(result.stderr).toMatch(/timed out/i);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
