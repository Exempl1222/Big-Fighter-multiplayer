import { Room, defineRoom, defineServer } from 'colyseus';
import { listen } from '@colyseus/tools';
import { schema, t } from '@colyseus/schema';

// Same bits as Task 6 (shared/src/input.ts Button)
const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8;
const STEP = 4; // px per tick per held direction

const Box = schema({ x: t.float32(), y: t.float32() }, 'Box');
const SpikeState = schema({ boxes: t.map(Box) }, 'SpikeState');

class SpikeRoom extends Room {
  maxClients = 8;
  patchRate = 1000 / 20;
  state = new SpikeState();
  private held = new Map<string, number>();

  onCreate() {
    this.onMessage('input', (client, mask: number) => {
      this.held.set(client.sessionId, mask | 0);
    });
    this.setSimulationInterval(() => {
      this.state.boxes.forEach((box: any, id: string) => {
        const m = this.held.get(id) ?? 0;
        if (m & LEFT) box.x -= STEP;
        if (m & RIGHT) box.x += STEP;
        if (m & UP) box.y -= STEP;
        if (m & DOWN) box.y += STEP;
      });
    }, 1000 / 30);
  }

  onJoin(client: { sessionId: string }) {
    const box = new Box();
    box.x = 100 + Math.random() * 400;
    box.y = 100 + Math.random() * 300;
    this.state.boxes.set(client.sessionId, box);
  }

  onLeave(client: { sessionId: string }) {
    this.state.boxes.delete(client.sessionId);
    this.held.delete(client.sessionId);
  }
}

const server = defineServer({ rooms: { spike: defineRoom(SpikeRoom) } });
listen(server, 2567);
