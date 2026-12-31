"""Стенд передачи видео. Браузеры с имитацией камеры и обменом SDP через Playwright."""

from playwright.sync_api import sync_playwright


def surface(browser, address):
    page = browser.new_page(permissions=["camera"])
    # Внешний адрес нужен лишь для проверки безопасного контекста. HTTP-запросы перехватываются.
    page.route("**/*", lambda route: route.fulfill(content_type="text/html", body="""
        <!doctype html><title>Проверка камеры</title><video autoplay muted playsinline></video>
    """))
    page.goto(address)
    return page


def description(page, proposal=None):
    # Полный обмен после сбора кандидатов. Никакой службы подключения к пульту здесь нет.
    return page.evaluate("""async proposal => {
        const pc = window.peer = new RTCPeerConnection({iceServers: []})
        if (proposal) {
            pc.ontrack = event => document.querySelector('video').srcObject = event.streams[0]
            await pc.setRemoteDescription(proposal)
        } else {
            const stream = window.camera = await navigator.mediaDevices.getUserMedia({
                video: {width: 640, height: 360, frameRate: 15}, audio: false
            })
            pc.addTrack(stream.getVideoTracks()[0], stream)
        }
        await pc.setLocalDescription()
        if (pc.iceGatheringState !== 'complete') await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Истекло время сбора адресов')), 8000)
            pc.onicegatheringstatechange = () => {
                if (pc.iceGatheringState !== 'complete') return
                clearTimeout(timer)
                resolve()
            }
        })
        return pc.localDescription.toJSON()
    }""", proposal)


def connect(sender, receiver):
    offer = description(sender)
    assert "m=audio" not in offer["sdp"]
    answer = description(receiver, offer)
    sender.evaluate("answer => peer.setRemoteDescription(answer)", answer)
    receiver.wait_for_function("""() => {
        const video = document.querySelector('video')
        return peer.connectionState === 'connected' && video.videoWidth === 640 &&
            video.videoHeight === 360 && video.currentTime > 1 && !video.srcObject.getAudioTracks().length
    }""", timeout=12000)
    frames, local, remote = receiver.evaluate("""async () => {
        const report = await peer.getStats()
        const stats = [...report.values()]
        const inbound = stats.find(s => s.type === 'inbound-rtp' && s.kind === 'video')
        const transport = stats.find(s => s.type === 'transport' && s.selectedCandidatePairId)
        const pair = report.get(transport.selectedCandidatePairId)
        return [inbound.framesDecoded, report.get(pair.localCandidateId).candidateType,
                report.get(pair.remoteCandidateId).candidateType]
    }""")
    assert frames > 0 and local == remote == "host"
    print(f"Прямое соединение, 640×360, декодировано кадров {frames}, звука нет.")
    sender.evaluate("() => {camera.getTracks().forEach(track => track.stop()); peer.close()}")
    receiver.evaluate("""() => {
        peer.close()
        document.querySelector('video').srcObject = null
    }""")
    assert sender.evaluate("camera.getTracks().every(t => t.readyState === 'ended')")


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--use-fake-device-for-media-stream"])
        try:
            insecure = surface(browser, "http://192.0.2.1/")
            assert insecure.evaluate("!isSecureContext && !navigator.mediaDevices?.getUserMedia")
            print("При обычном HTTP на сетевом адресе камера недоступна.")
            insecure.context.close()
            sender = surface(browser, "http://localhost/")
            receiver = surface(browser, "http://127.0.0.1/")
            connect(sender, receiver)
            connect(sender, receiver)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
