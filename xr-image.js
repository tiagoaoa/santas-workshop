// A WebXR camera texture is opaque. Only sample it in a shader during its
// owning XRFrame. A small RGBA target supplies top-down pixels to the workers.
export class XRImage {
    gl;
    program;
    color;
    buffer;
    width = 0;
    height = 0;
    constructor(gl) {
        this.gl = gl;
        const program = gl.createProgram();
        const attach = (kind, src) => {
            const shader = gl.createShader(kind);
            gl.shaderSource(shader, '#version 300 es\n' + src);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                throw Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        };
        attach(gl.VERTEX_SHADER, `
      out highp vec2 uv;
      void main() {
        vec2 p=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
        uv=vec2(p.x,1.-p.y);
        gl_Position=vec4(p*2.-1.,0.,1.);
      }`);
        attach(gl.FRAGMENT_SHADER, `
      precision highp float;
      in highp vec2 uv;
      uniform sampler2D image;
      out vec4 color;
      void main(){ color=texture(image,uv); }`);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
            throw Error(gl.getProgramInfoLog(program));
        this.program = program;
        this.color = gl.createTexture();
        this.buffer = gl.createFramebuffer();
    }
    read(image, aspect, projection) {
        const gl = this.gl;
        const width = aspect < 1 ? Math.round(1056 * aspect) : 848, height = Math.round(width / aspect);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer);
        if (width !== this.width || height !== this.height) {
            gl.bindTexture(gl.TEXTURE_2D, this.color);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.color, 0);
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                throw Error('Could not create the camera reader');
            this.width = width;
            this.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(this.program);
        gl.bindTexture(gl.TEXTURE_2D, image);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const pixels = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { width, height, rgba: pixels.buffer, projection };
    }
    close() {
        this.gl.deleteProgram(this.program);
        this.gl.deleteTexture(this.color);
        this.gl.deleteFramebuffer(this.buffer);
    }
}
