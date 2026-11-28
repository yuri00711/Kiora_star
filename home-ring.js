(function () {
    "use strict";
    const canvas = document.getElementById("home-ring-trail");
    const hero = document.querySelector(".home-ring-hero");
    const cover = document.getElementById("home-writing-cover");
    if (!canvas || !hero || !cover) return;
    const layer = canvas.parentElement;
    const context = canvas.getContext("2d");
    if (!context) return;

    function draw() {
        const bounds = layer.getBoundingClientRect();
        const sky = hero.getBoundingClientRect();
        const art = cover.getBoundingClientRect();
        if (!bounds.width || !sky.height || !art.height) return;
        const width = bounds.width;
        const endpointX = art.left - bounds.left + art.width * .45;
        const endpointY = art.top - bounds.top + Math.min(62, art.height * .29);
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const height = Math.ceil(endpointY + 10);
        canvas.style.height = height + "px";
        canvas.width = Math.ceil(width * ratio);
        canvas.height = Math.ceil(height * ratio);
        context.scale(ratio, ratio);

        const compact = width < 850;
        const skyHeight = sky.height;
        context.lineWidth = compact ? 1.35 : 1.65;
        const gold = context.createLinearGradient(width, 0, endpointX, endpointY);
        gold.addColorStop(0, "#fff6dd");
        gold.addColorStop(.63, "#fff2c8");
        gold.addColorStop(1, "#f5df9a");
        context.strokeStyle = gold;
        context.beginPath();
        context.moveTo(width + 3, skyHeight * (compact ? .51 : .076));
        if (compact) {
            context.bezierCurveTo(width * .74, skyHeight * .65, width * .81, skyHeight * .90, endpointX, endpointY);
        } else {
            context.bezierCurveTo(width * .82, skyHeight * .18, width * .72, skyHeight * .36, width * .59, skyHeight * .49);
            context.bezierCurveTo(width * .46, skyHeight * .74, width * .22, skyHeight * .78, endpointX, endpointY);
        }
        context.stroke();
        context.beginPath();
        context.arc(endpointX, endpointY, compact ? 3.8 : 5, 0, Math.PI * 2);
        context.fillStyle = "#fff0bd";
        context.fill();
    }

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(hero);
    observer.observe(layer);
    observer.observe(cover);
})();
