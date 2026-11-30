package bridge

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const mini2RingRoot = "/sys/class/leds"

type ringRGB [3]int

type mini2RingZone struct {
	paths          [3]string
	native, output ringRGB
	owned          bool
}

var mini2Ring struct {
	sync.Mutex
	owner *Native
	id    string
	stop  context.CancelFunc
	done  chan struct{}
}

func stopMini2Ring(owner *Native, id string) {
	mini2Ring.Lock()
	defer mini2Ring.Unlock()
	if mini2Ring.stop != nil && mini2Ring.owner == owner && (id == "" || mini2Ring.id == id) {
		mini2Ring.stop()
	}
}

func startMini2Ring(owner *Native, p *nativeRequest) {
	if p.replyModel == "" || p.ctx.Err() != nil {
		return
	}
	if _, err := os.Stat(mini2RingRoot + "/mini2:red:ring1/brightness"); err != nil {
		return
	}
	mini2Ring.Lock()
	defer mini2Ring.Unlock()
	if mini2Ring.owner == owner && mini2Ring.id == p.id && mini2Ring.done != nil {
		return
	}
	if mini2Ring.stop != nil {
		mini2Ring.stop()
	}
	ctx, stop := context.WithTimeout(p.ctx, 35*time.Second)
	previous := mini2Ring.done
	done := make(chan struct{})
	mini2Ring.owner, mini2Ring.id, mini2Ring.stop, mini2Ring.done = owner, p.id, stop, done
	go func(model string) {
		defer close(done)
		defer stop()
		if previous != nil {
			<-previous
		}
		if ctx.Err() == nil {
			runMini2Ring(ctx, model)
		}
	}(p.replyModel)
}

func (z *mini2RingZone) read() (ringRGB, error) {
	var rgb ringRGB
	for channel, path := range z.paths {
		data, err := os.ReadFile(path)
		if err != nil {
			return rgb, err
		}
		value, err := strconv.Atoi(strings.TrimSpace(string(data)))
		if err != nil || value < 0 || value > 255 {
			return rgb, fmt.Errorf("invalid Mini 2 ring brightness")
		}
		rgb[channel] = value
	}
	return rgb, nil
}

func (z *mini2RingZone) write(from, to ringRGB) error {
	for channel, path := range z.paths {
		if from[channel] == to[channel] {
			continue
		}
		if err := os.WriteFile(path, []byte(strconv.Itoa(to[channel])), 0); err != nil {
			return err
		}
		if z.owned {
			z.output[channel] = to[channel]
		}
	}
	return nil
}

func runMini2Ring(ctx context.Context, model string) {
	var zones [6]mini2RingZone
	for zone := range zones {
		for channel, name := range [...]string{"red", "green", "blue"} {
			zones[zone].paths[channel] = fmt.Sprintf("%s/mini2:%s:ring%d/brightness", mini2RingRoot, name, zone+1)
		}
	}
	defer func() {
		for i := range zones {
			z := &zones[i]
			if current, err := z.read(); err == nil && z.owned && current == z.output {
				_ = z.write(current, z.native)
			}
		}
	}()
	tick := time.NewTicker(32 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		for i := range zones {
			if ctx.Err() != nil {
				return
			}
			z := &zones[i]
			current, err := z.read()
			if err != nil {
				slog.Warn("native_ring_read_failed", "error", err)
				return
			}
			if z.owned && current == z.output {
				continue
			}
			z.owned = false
			target := mini2RingColor(current, model)
			if current == target {
				continue
			}
			z.native, z.output, z.owned = current, current, true
			if err := z.write(current, target); err != nil {
				slog.Warn("native_ring_write_failed", "error", err)
				return
			}
		}
	}
}

func mini2RingColor(current ringRGB, model string) ringRGB {
	// Leave darkness and the firmware's red status signal alone.
	if current[1] == 0 && current[2] == 0 {
		return current
	}
	brightness := max(current[0], current[1], current[2])
	switch model {
	case "gemini":
		return ringRGB{brightness, 0, 0}
	case "gpt-oss":
		return ringRGB{brightness, brightness * 9 / 10, 0}
	default:
		return current
	}
}
